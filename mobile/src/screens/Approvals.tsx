// Everything waiting for the signed-in person's decision: the same list as the website's Approvals page.
// Leave, off-site work, employee requests, new staff and time corrections are decided here; the rest open on the website.
import { useState } from "react";
import { Alert, Linking, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { API_URL, api, type ApprovalGroup, type Approvals as Data } from "../api";
import { Button, Card, Empty, ErrorText, Failed, H, Loading, Muted, OkText, Pill, input } from "../ui";
import { showToast } from "../toast";
import { useLoad } from "../useLoad";

export default function Approvals({ onChange }: { onChange?: (waiting: number) => void }) {
  const { data, setData, error, refreshing, reload } = useLoad<Data>("approvals");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});

  async function decide(g: ApprovalGroup, id: string, decision: "approve" | "reject" | "review") {
    const note = (notes[id] ?? "").trim();
    if (decision === "reject" && g.rejectNeedsReason && !note) { setMsg({ error: "Write the reason first. The person is told why." }); return; }
    setBusy(id + decision); setMsg({});
    try {
      const r = await api<Data>("approvals", { method: "POST", body: { kind: g.key, id, decision, note } });
      setData(r); onChange?.(r.total); setMsg({ ok: r.message }); showToast(r.message || "Saved");
      setNotes((n) => { const { [id]: _, ...rest } = n; return rest; });
    } catch (e) { setMsg({ error: e instanceof Error ? e.message : "Could not save." }); }
    setBusy("");
  }
  // Rejecting tells the person and cannot be undone here, so it asks first
  const confirmReject = (g: ApprovalGroup, id: string, title: string) =>
    Alert.alert(g.key === "requests" || g.key === "clientRequests" ? "Decline this request?" : "Reject this?", `${title}\n\nThe person is told${(notes[id] ?? "").trim() ? " with your note" : ""}.`, [
      { text: "Cancel", style: "cancel" },
      { text: g.key === "requests" || g.key === "clientRequests" ? "Decline" : "Reject", style: "destructive", onPress: () => decide(g, id, "reject") },
    ]);

  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} keyboardShouldPersistTaps="handled">
      <H>Approvals</H>
      <Muted>{data.total ? `${data.total} waiting for you, oldest first.` : "Everything waiting for your decision appears here."}</Muted>
      <OkText>{msg.ok}</OkText>
      <ErrorText>{msg.error}</ErrorText>
      {data.groups.length === 0 && <Empty title="Nothing is waiting for you" hint="Leave, off-site work, employee requests and other approvals you can give will show here." />}
      {data.groups.map((g) => (
        <View key={g.key} style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><Text style={{ fontWeight: "700", fontSize: 16 }}>{g.label}</Text><Pill text={String(g.count)} tone="primary" /></View>
          <Muted>{g.what}</Muted>
          {g.rows.map((r) => (
            <Card key={r.id}>
              <Text style={{ fontWeight: "600" }}>{r.who ? `${r.who}: ` : ""}{r.title}</Text>
              {r.sub ? <Muted>{r.sub}</Muted> : null}
              <Muted>{r.waiting}</Muted>
              {g.onPhone ? (
                <>
                  <TextInput value={notes[r.id] ?? ""} onChangeText={(v) => setNotes({ ...notes, [r.id]: v })} placeholder={g.rejectNeedsReason ? "Note (needed to reject)" : "Note (optional)"} maxLength={1000} multiline style={input} accessibilityLabel="Decision note" />
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <View style={{ flex: 1 }}><Button title={g.key === "clientRequests" ? "Accept as a task" : "Approve"} busy={busy === r.id + "approve"} disabled={!!busy} onPress={() => decide(g, r.id, "approve")} /></View>
                    <View style={{ flex: 1 }}><Button title={g.key === "requests" || g.key === "clientRequests" ? "Decline" : "Reject"} kind="ghost" busy={busy === r.id + "reject"} disabled={!!busy} onPress={() => confirmReject(g, r.id, r.title)} /></View>
                  </View>
                  {g.canReview && <Button title="Take up (tell them HR is on it)" kind="ghost" busy={busy === r.id + "review"} disabled={!!busy} onPress={() => decide(g, r.id, "review")} />}
                </>
              ) : null}
            </Card>
          ))}
          {g.count > g.rows.length && <Muted>{g.count - g.rows.length} more on the website.</Muted>}
          {!g.onPhone && (
            <Card>
              <Muted>These are decided on the website, where the full details are.</Muted>
              <Button title="Open on website" kind="ghost" onPress={() => Linking.openURL(`${API_URL}${g.webPath}`)} />
            </Card>
          )}
        </View>
      ))}
    </ScrollView>
  );
}
