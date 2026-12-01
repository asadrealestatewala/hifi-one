// The Finance section: money received today and this month, unpaid invoices by age with the client's number to call, and expense
// vouchers waiting for review. Read-only: payments, postings and voucher decisions stay on the website, where the ledger is.
import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { API_URL, type FinanceToday } from "../api";
import { Button, C, Card, Empty, Failed, H, Loading, Muted, Pill, fmtDate, fmtMoney } from "../ui";
import { useLoad } from "../useLoad";

export default function Finance() {
  const { data, error, refreshing, reload } = useLoad<FinanceToday>("finance");
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  const sum = (rows: FinanceToday["today"]) => (rows.length ? rows.map((r) => `${fmtMoney(r.amount, r.currency)} (${r.count})`).join("\n") : "Nothing yet");
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      <H>Finance</H>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Card style={{ flex: 1 }}><Muted>Received today</Muted><Text style={{ fontWeight: "800", color: C.success }}>{sum(data.today)}</Text></Card>
        <Card style={{ flex: 1 }}><Muted>This month</Muted><Text style={{ fontWeight: "800", color: C.fg }}>{sum(data.month)}</Text></Card>
      </View>
      <Text style={{ fontWeight: "700", color: C.fg }}>Unpaid invoices by age</Text>
      {data.buckets.length === 0 ? <Muted>No unpaid invoices.</Muted> : (
        <Card>
          {data.buckets.map((b) => (
            <View key={b.bucket} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
              <Text style={{ color: b.bucket === "Not yet due" ? C.fg : C.danger }}>{b.bucket} ({b.count})</Text>
              <Text style={{ color: C.fg, textAlign: "right" }}>{b.amounts.map((a) => fmtMoney(a.amount, a.currency)).join("\n")}</Text>
            </View>
          ))}
        </Card>
      )}
      <Text style={{ fontWeight: "700", color: C.fg }}>Overdue, oldest first</Text>
      {data.invoices.length === 0 ? <Empty title="Nothing overdue" /> : data.invoices.map((i) => (
        <Card key={i.id}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
            <Text style={{ fontWeight: "600", color: C.fg, flex: 1 }}>{i.client}</Text>
            <Text style={{ fontWeight: "700", color: C.danger }}>{fmtMoney(i.outstanding, i.currency)}</Text>
          </View>
          <Muted>{i.number}{i.due ? ` · due ${fmtDate(i.due)}` : ""}</Muted>
          <Pill text={i.bucket} tone="danger" />
          {i.phone ? <Pressable accessibilityRole="button" onPress={() => Linking.openURL(`tel:${i.phone}`)} hitSlop={6}><Text style={{ color: C.primary, fontWeight: "700" }}>Call {i.phone}</Text></Pressable> : <Muted>No phone number on the client record.</Muted>}
        </Card>
      ))}
      {data.vouchers && (
        <>
          <Text style={{ fontWeight: "700", color: C.fg }}>Vouchers waiting</Text>
          {data.vouchers.length === 0 ? <Muted>No vouchers to review.</Muted> : data.vouchers.map((v) => (
            <Card key={v.id}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <Text style={{ fontWeight: "600", color: C.fg, flex: 1 }}>{v.number} · {v.payee}</Text>
                <Text style={{ fontWeight: "700", color: C.fg }}>{fmtMoney(v.amount, v.currency)}</Text>
              </View>
              <Muted>{v.description} · {v.date}</Muted>
              <Pill text={v.status === "SUBMITTED" ? "Submitted" : "In review"} tone="warning" />
            </Card>
          ))}
          {data.vouchers.length > 0 && <Button title="Review on the website" kind="ghost" onPress={() => Linking.openURL(`${API_URL}/expenses`)} />}
        </>
      )}
      <Muted>Recording payments and posting to the books stays on the website.</Muted>
    </ScrollView>
  );
}
