// The Partners section (partners.manage): new inquiries to answer, applications to read and reject, and certificates running out.
// Approving an application sets the partner's type, rate and Solutions, so it stays on the website. ID documents never come here.
import { useState } from "react";
import { Alert, Linking, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { API_URL, api, type PartnersInbox } from "../api";
import { Button, C, Card, Chips, Empty, ErrorText, Failed, H, Loading, Muted, OkText, Pill, fmtDate, input } from "../ui";
import { useLoad } from "../useLoad";

type Part = "inquiries" | "applications" | "certificates";

export default function Partners() {
  const { data, setData, error, refreshing, reload } = useLoad<PartnersInbox>("partners");
  const [part, setPart] = useState<Part>("inquiries");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  async function act(body: object, key: string) {
    setBusy(key); setMsg({});
    try { const r = await api<PartnersInbox>("partners", { method: "POST", body }); setData(r); setMsg({ ok: r.message }); }
    catch (e) { setMsg({ error: e instanceof Error ? e.message : "Could not save." }); }
    setBusy("");
  }
  const reject = (id: string, name: string) => {
    const reason = (notes[id] ?? "").trim();
    if (reason.length < 3) { setMsg({ error: "Write the reason first. It is emailed to the applicant." }); return; }
    Alert.alert("Reject this application?", `${name} is emailed your reason.`, [{ text: "Cancel", style: "cancel" }, { text: "Reject", style: "destructive", onPress: () => act({ op: "reject", id, reason }, id + "reject") }]);
  };
  const call = (phone: string | null) => phone ? <Pressable accessibilityRole="button" onPress={() => Linking.openURL(`tel:${phone}`)} hitSlop={6}><Text style={{ color: C.primary, fontWeight: "700" }}>Call {phone}</Text></Pressable> : null;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} keyboardShouldPersistTaps="handled">
      <H>Partners</H>
      <Muted>{data.partners} active partner{data.partners === 1 ? "" : "s"}</Muted>
      <Chips items={[["inquiries", `Inquiries (${data.inquiries.length})`], ["applications", `Applications (${data.applications.length})`], ["certificates", `Expiring (${data.certificates.length})`]]} value={part} onChange={setPart} />
      <OkText>{msg.ok}</OkText>
      <ErrorText>{msg.error}</ErrorText>
      {part === "inquiries" && (data.inquiries.length === 0 ? <Empty title="No new inquiries" /> : data.inquiries.map((q) => (
        <Card key={q.id}>
          <Text style={{ fontWeight: "600", color: C.fg }}>{q.name}</Text>
          <Muted>{[q.type, q.city, q.email, fmtDate(q.createdAt)].filter(Boolean).join(" · ")}</Muted>
          <Text style={{ color: C.fg }}>{q.message}</Text>
          {call(q.phone)}
          <TextInput value={notes[q.id] ?? ""} onChangeText={(v) => setNotes({ ...notes, [q.id]: v })} placeholder="Note for the team (optional)" multiline maxLength={2000} style={input} accessibilityLabel="Note" />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}><Button title="Mark replied" busy={busy === q.id + "REPLIED"} disabled={!!busy} onPress={() => act({ op: "inquiry", id: q.id, status: "REPLIED", note: notes[q.id] ?? "" }, q.id + "REPLIED")} /></View>
            <View style={{ flex: 1 }}><Button title="Close" kind="ghost" busy={busy === q.id + "CLOSED"} disabled={!!busy} onPress={() => act({ op: "inquiry", id: q.id, status: "CLOSED", note: notes[q.id] ?? "" }, q.id + "CLOSED")} /></View>
          </View>
        </Card>
      )))}
      {part === "applications" && (data.applications.length === 0 ? <Empty title="No new applications" /> : data.applications.map((a) => (
        <Card key={a.id}>
          <Text style={{ fontWeight: "600", color: C.fg }}>{a.name}{a.company ? ` · ${a.company}` : ""}</Text>
          <Muted>{[a.type, `${a.city}, ${a.country}`, a.email, fmtDate(a.createdAt)].join(" · ")}</Muted>
          {a.salesExperience ? <Text style={{ color: C.fg }}>{a.salesExperience}</Text> : null}
          {a.solutionCodes.length > 0 && <Pill text={`Solutions: ${a.solutionCodes.join(", ")}`} tone="primary" />}
          {call(a.phone)}
          <Button title="Approve on the website" kind="ghost" onPress={() => Linking.openURL(`${API_URL}/partner-stack?open=${encodeURIComponent(a.id)}`)} />
          <TextInput value={notes[a.id] ?? ""} onChangeText={(v) => setNotes({ ...notes, [a.id]: v })} placeholder="Reason (needed to reject, emailed to them)" multiline maxLength={600} style={input} accessibilityLabel="Reason for rejecting" />
          <Button title="Reject" kind="ghost" busy={busy === a.id + "reject"} disabled={!!busy} onPress={() => reject(a.id, a.name)} />
        </Card>
      )))}
      {part === "certificates" && (data.certificates.length === 0 ? <Empty title="No certificates running out in the next 30 days" /> : data.certificates.map((c) => (
        <Card key={c.id}>
          <Text style={{ fontWeight: "600", color: C.fg }}>{c.partner}</Text>
          <Muted>{c.solution} · {c.expired ? "expired" : "expires"} {fmtDate(c.expiresAt)}</Muted>
          {c.expired && <Pill text="Expired" tone="danger" />}
          {call(c.phone)}
        </Card>
      )))}
    </ScrollView>
  );
}
