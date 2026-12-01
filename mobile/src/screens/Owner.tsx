// The owner's view of the company (dashboard.executive): money in this month, overdue, profit, leads, people in today and what
// is waiting. The figures come from the website's dashboard loaders, so they always agree with the reports. Read-only.
import { RefreshControl, ScrollView, Text, View } from "react-native";
import type { Money, OwnerToday } from "../api";
import { C, Card, Failed, H, Loading, Muted, fmtDate, fmtMoney } from "../ui";
import { useLoad } from "../useLoad";

const list = (m: Money[]) => (m.length ? m.map((x) => fmtMoney(x.amount, x.currency)).join("\n") : "Nothing");

function Figure({ label, value, tone }: { label: string; value: string; tone?: "danger" | "success" }) {
  return (
    <Card style={{ flexBasis: "47%", flexGrow: 1 }}>
      <Muted>{label}</Muted>
      <Text style={{ fontSize: 18, fontWeight: "800", color: tone === "danger" ? C.danger : tone === "success" ? C.success : C.fg }}>{value}</Text>
    </Card>
  );
}

export default function Owner() {
  const { data, error, refreshing, reload } = useLoad<OwnerToday>("owner");
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  const w = data.waiting;
  const waiting = [
    w.followUps ? `${w.followUps} sales follow-ups due` : null, w.vouchers ? `${w.vouchers} expense vouchers to review` : null, w.commissions ? `${w.commissions} commissions to approve` : null,
    w.leave ? `${w.leave} leave requests` : null, w.lateTasks ? `${w.lateTasks} late tasks across projects` : null, w.openIssues ? `${w.openIssues} problems reported in tasks` : null,
    w.notMarked ? `${w.notMarked} staff have not marked attendance` : null,
  ].filter(Boolean) as string[];
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      <H>Company today</H>
      <Muted>This month: {fmtDate(data.month.from)} to {fmtDate(data.month.to)}</Muted>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {data.collected && <Figure label="Money received" value={list(data.collected)} tone="success" />}
        {data.overdue && <Figure label={`Overdue (${data.overdue.count} invoice${data.overdue.count === 1 ? "" : "s"})`} value={list(data.overdue.amounts)} tone={data.overdue.count ? "danger" : undefined} />}
        {data.leads && <Figure label="New leads" value={`${data.leads.fresh} (of ${data.leads.total})`} />}
        <Figure label="Active projects" value={String(data.activeProjects)} />
        {w.staff !== null && <Figure label="Staff in today" value={`${w.present ?? 0} of ${w.staff}`} />}
      </View>
      <Text style={{ fontWeight: "700", color: C.fg }}>Profit this month</Text>
      {data.profit.length === 0 ? <Muted>No income or expenses posted this month yet.</Muted> : data.profit.map((p) => (
        <Card key={p.currency}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Muted>Revenue</Muted><Text style={{ color: C.fg }}>{fmtMoney(p.revenue, p.currency)}</Text></View>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Muted>Expenses</Muted><Text style={{ color: C.fg }}>{fmtMoney(p.expenses, p.currency)}</Text></View>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={{ fontWeight: "700", color: C.fg }}>Net profit</Text><Text style={{ fontWeight: "700", color: Number(p.net) < 0 ? C.danger : C.success }}>{fmtMoney(p.net, p.currency)}</Text></View>
        </Card>
      ))}
      <Text style={{ fontWeight: "700", color: C.fg }}>Waiting</Text>
      {waiting.length === 0 ? <Muted>Nothing is waiting.</Muted> : <Card>{waiting.map((x) => <Text key={x} style={{ color: C.fg }}>• {x}</Text>)}</Card>}
      <Muted>Full reports and every figure behind these numbers are on the website&apos;s dashboard.</Muted>
    </ScrollView>
  );
}
