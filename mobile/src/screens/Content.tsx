// The Content section: the week's posts and what waits on me, a post's words and history, and the next step in the workflow.
// The server checks each move: the workflow, the client's project manager, the captions, content.manage or content.publish.
import { useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { api, type ContentDetail, type ContentWeek, type PostRow } from "../api";
import { Back, Button, C, Card, Empty, ErrorText, Failed, H, Loading, Muted, OkText, Pill, fmtDate, input } from "../ui";
import { useLoad } from "../useLoad";

const tone = (s: string) => (s === "PUBLISHED" || s === "APPROVED" ? "success" : s === "CHANGES_REQUESTED" ? "danger" : s === "CLIENT_REVIEW" || s === "SCHEDULED" ? "primary" : s === "INTERNAL_REVIEW" ? "warning" : "neutral");

export default function Content() {
  const [from, setFrom] = useState("");
  const [post, setPost] = useState<string | null>(null);
  const { data, error, refreshing, reload } = useLoad<ContentWeek>(`content${from ? `?from=${from}` : ""}`);
  if (post) return <Post id={post} onBack={() => { setPost(null); reload(); }} />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      <H>Content</H>
      {!data ? (error ? <Failed error={error} reload={reload} /> : <Loading />) : (
        <>
          {data.waiting.length > 0 && <Text style={{ fontWeight: "700", color: C.fg }}>Waiting on you</Text>}
          {data.waiting.map((p) => <PostCard key={p.id} p={p} onOpen={setPost} />)}
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous week" hitSlop={10} onPress={() => setFrom(data.prev)}><Text style={{ color: C.primary, fontWeight: "700" }}>‹ Earlier</Text></Pressable>
            <Text style={{ fontWeight: "700", color: C.fg }}>{fmtDate(data.from)} to {fmtDate(data.to)}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Next week" hitSlop={10} onPress={() => setFrom(data.next)}><Text style={{ color: C.primary, fontWeight: "700" }}>Later ›</Text></Pressable>
          </View>
          {data.week.length === 0 ? <Empty title="Nothing planned this week" hint="Posts are planned on the website's content calendar." /> : data.week.map((p) => <PostCard key={p.id} p={p} onOpen={setPost} />)}
        </>
      )}
    </ScrollView>
  );
}

function PostCard({ p, onOpen }: { p: PostRow; onOpen: (id: string) => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => onOpen(p.id)}>
      <Card>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ fontWeight: "600", color: C.fg, flex: 1 }}>{p.title}</Text>
          <Pill text={p.statusLabel} tone={tone(p.status)} />
        </View>
        <Muted>{[p.date ? `${fmtDate(p.date)}${p.time ? ` ${p.time}` : ""}` : "No date", p.client, `${p.type} on ${p.platforms.join(", ")}`].filter(Boolean).join(" · ")}</Muted>
      </Card>
    </Pressable>
  );
}

function Post({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, setData, error, refreshing, reload } = useLoad<ContentDetail>(`content/${id}`);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  async function move(to: string, needsReason: boolean) {
    if (needsReason && !comment.trim()) { setMsg({ error: "Write the reason first, so the writer knows what to change." }); return; }
    setBusy(to); setMsg({});
    try { const r = await api<ContentDetail>(`content/${id}`, { method: "POST", body: { to, comment } }); setData(r); setMsg({ ok: r.message }); setComment(""); }
    catch (e) { setMsg({ error: e instanceof Error ? e.message : "Could not save." }); }
    setBusy("");
  }
  // Publishing and sending back are hard to take back, so they ask first
  const ask = (to: string, label: string, needsReason: boolean) =>
    to === "PUBLISHED" || needsReason ? Alert.alert(`${label}?`, data.item.title, [{ text: "Cancel", style: "cancel" }, { text: label, onPress: () => move(to, needsReason) }]) : move(to, needsReason);
  const i = data.item;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} keyboardShouldPersistTaps="handled">
      <Back title="Content" onPress={onBack} />
      <H>{i.title}</H>
      <Pill text={i.statusLabel} tone={tone(i.status)} />
      <Muted>{[i.client, i.date ? `${fmtDate(i.date)}${i.time ? ` ${i.time}` : ""}` : "No date", `${i.type} on ${i.platforms.join(", ")}`].join(" · ")}</Muted>
      {i.brief ? <Card><Muted>Brief</Muted><Text style={{ color: C.fg }}>{i.brief}</Text></Card> : null}
      <Card>
        <Muted>Caption</Muted>
        <Text style={{ color: C.fg }}>{i.copy || "No caption yet."}</Text>
        {i.hashtags ? <Text style={{ color: C.primary }}>{i.hashtags}</Text> : null}
      </Card>
      <OkText>{msg.ok}</OkText>
      <ErrorText>{msg.error}</ErrorText>
      {data.moves.length > 0 ? (
        <>
          <TextInput value={comment} onChangeText={setComment} placeholder={data.moves.some((m) => m.needsReason) ? "Comment (needed to send back)" : "Comment (optional)"} multiline maxLength={1000} style={input} accessibilityLabel="Comment" />
          {data.moves.map((m) => <Button key={m.to} title={`Move to ${m.label.toLowerCase()}`} kind={m.needsReason ? "ghost" : "primary"} busy={busy === m.to} disabled={!!busy} onPress={() => ask(m.to, `Move to ${m.label.toLowerCase()}`, m.needsReason)} />)}
        </>
      ) : <Muted>Nothing for you to move here. Edit captions and media on the website.</Muted>}
      {data.history.length > 0 && <Text style={{ fontWeight: "700", color: C.fg, marginTop: 6 }}>History</Text>}
      {data.history.map((h) => (
        <Muted key={h.id}>{fmtDate(h.at)} · {h.by ?? "Someone"}: {h.from ? `${h.from} to ` : ""}{h.to}{h.comment ? ` ("${h.comment}")` : ""}</Muted>
      ))}
    </ScrollView>
  );
}
