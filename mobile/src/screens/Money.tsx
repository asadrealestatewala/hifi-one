// The person's own money: payslips (once a run is approved), commission statement, and expense vouchers with a form to submit one.
// Only ever the signed-in person's own records. Receipts are kept by hand for now: the website has no receipt storage yet either.
import { useState } from "react";
import { RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { api, type MyCommissions, type MyVouchers, type Payslip } from "../api";
import { Button, C, Card, Chips, Empty, ErrorText, Failed, Loading, Muted, OkText, Pill, fmtDate, fmtMoney, input } from "../ui";
import { useLoad } from "../useLoad";

const row = (label: string, value: string, bold = false) => (
  <View key={label} style={{ flexDirection: "row", justifyContent: "space-between" }}>
    <Text style={{ color: bold ? C.fg : C.muted, fontWeight: bold ? "700" : "400" }}>{label}</Text>
    <Text style={{ color: C.fg, fontWeight: bold ? "700" : "400" }}>{value}</Text>
  </View>
);

export function Payslips() {
  const { data, error, refreshing, reload } = useLoad<{ rows: Payslip[] }>("me/payslips");
  const [open, setOpen] = useState<string | null>(null);
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      {data.rows.length === 0 ? <Empty title="No payslips yet" hint="A payslip shows here once the month's payroll is approved." /> : data.rows.map((p) => {
        const m = (v: string) => fmtMoney(v, p.currency);
        return (
          <Card key={p.id}>
            {row(p.period, `${m(p.net)} net`, true)}
            <Pill text={p.status === "PAID" ? "Paid" : "Approved"} tone={p.status === "PAID" ? "success" : "primary"} />
            {open === p.id ? (
              <>
                {row("Basic", m(p.basic))}
                {row("Allowance", m(p.allowance))}
                {Number(p.bonus) ? row("Bonus", m(p.bonus)) : null}
                {Number(p.commission) ? row("Commission", m(p.commission)) : null}
                {Number(p.unpaidDeduction) ? row(`Unpaid days (${p.unpaidDays})`, `- ${m(p.unpaidDeduction)}`) : null}
                {row("Gross", m(p.gross))}
                {row("Tax", `- ${m(p.tax)}`)}
                {row("Net pay", m(p.net), true)}
                <Muted>{p.workingDays} working days</Muted>
                <Button title="Hide details" kind="ghost" onPress={() => setOpen(null)} />
              </>
            ) : <Button title="Show details" kind="ghost" onPress={() => setOpen(p.id)} />}
          </Card>
        );
      })}
    </ScrollView>
  );
}

const STATUS: Record<string, string> = { EARNED: "Waiting for approval", APPROVED: "Approved, to be paid", PAID: "Paid" };

export function Commissions() {
  const { data, error, refreshing, reload } = useLoad<MyCommissions>("me/commissions");
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      {data.totals.length === 0 ? <Empty title="Nothing yet" hint="Commissions appear after clients you converted pay their invoices." /> : data.totals.map((t) => (
        <Card key={t.currency}>
          {row("Waiting for approval", fmtMoney(t.waiting, t.currency))}
          {row("Approved", fmtMoney(t.approved, t.currency))}
          {row("Paid", fmtMoney(t.paid, t.currency), true)}
        </Card>
      ))}
      {data.entries.map((e) => (
        <Card key={e.id}>
          {row(e.client ?? "Bonus", fmtMoney(e.amount, e.currency), true)}
          <Muted>{[e.invoice, fmtDate(e.at), STATUS[e.status] ?? e.status].filter(Boolean).join(" · ")}</Muted>
        </Card>
      ))}
    </ScrollView>
  );
}

const VSTATUS: Record<string, [string, "neutral" | "warning" | "danger" | "success" | "primary"]> = {
  SUBMITTED: ["Submitted", "warning"], UNDER_REVIEW: ["In review", "warning"], APPROVED: ["Approved", "primary"], POSTED: ["Approved", "primary"], PAID: ["Paid", "success"], REJECTED: ["Rejected", "danger"], CANCELLED: ["Cancelled", "neutral"],
};

export function Expenses() {
  const { data, setData, error, refreshing, reload } = useLoad<MyVouchers>("me/expenses");
  const today = new Date().toISOString().slice(0, 10);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ date: today, payee: "", description: "", justification: "", amount: "", currency: "PKR", expenseAccountId: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  async function submit() {
    if (!f.expenseAccountId) { setMsg({ error: "Choose what the money was spent on." }); return; }
    setBusy(true); setMsg({});
    try { const r = await api<MyVouchers>("me/expenses", { method: "POST", body: f }); setData(r); setMsg({ ok: r.message }); setAdding(false); setF({ ...f, payee: "", description: "", justification: "", amount: "" }); }
    catch (e) { setMsg({ error: e instanceof Error ? e.message : "Could not send." }); }
    setBusy(false);
  }
  const field = (k: keyof typeof f, label: string, extra: object = {}) => (
    <View style={{ gap: 4 }}>
      <Text style={{ color: C.fg, fontWeight: "600" }}>{label}</Text>
      <TextInput value={f[k]} onChangeText={set(k)} style={input} accessibilityLabel={label} {...extra} />
    </View>
  );
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} keyboardShouldPersistTaps="handled">
      <OkText>{msg.ok}</OkText>
      {adding ? (
        <Card>
          <Text style={{ fontWeight: "700", color: C.fg }}>Claim money you spent for work</Text>
          {field("date", "Date spent (YYYY-MM-DD)")}
          {field("payee", "Paid to")}
          {field("description", "What for")}
          {field("justification", "Why it was needed (optional)")}
          <Text style={{ color: C.fg, fontWeight: "600" }}>Category</Text>
          {data.accounts.length === 0 ? <Muted>No expense categories are set up yet. Ask finance.</Muted> : (
            <Chips items={data.accounts.map((a) => [a.id, a.name] as [string, string])} value={f.expenseAccountId} onChange={set("expenseAccountId")} />
          )}
          {field("amount", "Amount", { keyboardType: "decimal-pad" })}
          <Chips items={data.currencies.map((c) => [c, c] as [string, string])} value={f.currency} onChange={set("currency")} />
          <Muted>Keep the receipt. Finance may ask for it.</Muted>
          <ErrorText>{msg.error}</ErrorText>
          <Button title="Send for review" busy={busy} onPress={submit} />
          <Button title="Cancel" kind="ghost" onPress={() => { setAdding(false); setMsg({}); }} />
        </Card>
      ) : <Button title="Claim an expense" onPress={() => setAdding(true)} />}
      {data.rows.length === 0 ? <Empty title="No vouchers yet" /> : data.rows.map((v) => {
        const [label, tone] = VSTATUS[v.status] ?? [v.status, "neutral"];
        return (
          <Card key={v.id}>
            {row(`${v.number} · ${v.payee}`, fmtMoney(v.amount, v.currency), true)}
            <Muted>{v.description} · {v.date}</Muted>
            <Pill text={label} tone={tone} />
            {v.status === "REJECTED" && v.decisionNote ? <Muted>Reason: {v.decisionNote}</Muted> : null}
          </Card>
        );
      })}
    </ScrollView>
  );
}
