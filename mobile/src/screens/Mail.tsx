import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { api, type MailConversation, type MailFolder, type MailHome } from "../api";
import { enqueue, onOutboxChange, readOutbox, type OutboxItem } from "../outbox";
import { Back, Button, C, Card, Chips, Empty, ErrorText, Failed, Loading, Muted, Pill, fmtDate, fmtTime, input } from "../ui";
import { useLoad } from "../useLoad";

// Company mail on the phone: the mailboxes this person belongs to, their newest conversations, reading, replying and new emails.
// Conversations already opened stay readable offline. An email written offline waits in the Outbox and goes when the signal returns,
// from the mailbox's own address, once. Attachments and formatted (HTML) emails stay on the website.
export default function Mail({ onBack }: { onBack: () => void }) {
  const [box, setBox] = useState<string | null>(null);
  const [folder, setFolder] = useState<MailFolder>("inbox");
  const [open, setOpen] = useState<string | null>(null);
  const [compose, setCompose] = useState<{ mailboxId: string; threadId?: string; to?: string; subject?: string } | null>(null);
  const path = `mail?folder=${folder}${box ? `&box=${box}` : ""}`;
  const { data, error, refreshing, reload, savedAt } = useLoad<MailHome>(path);
  const pending = usePendingMail();

  if (compose) return <Compose draft={compose} boxes={data?.mailboxes ?? []} onDone={() => { setCompose(null); reload(); }} />;
  if (open) return <Conversation id={open} pending={pending.filter((p) => p.body.threadId === open)} onBack={() => { setOpen(null); reload(); }} onReply={(c) => setCompose(c)} />;
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  if (data.mailboxes.length === 0) {
    return <View style={{ padding: 16, gap: 10 }}><Back title="Back" onPress={onBack} /><Empty title="You do not have a mailbox yet" hint="Ask your administrator to create one for you or add you to a shared mailbox." /></View>;
  }
  const current = data.mailboxes.find((b) => b.id === data.mailboxId) ?? data.mailboxes[0];
  const newOnes = pending.filter((p) => !p.body.threadId && p.body.mailboxId === current.id);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      <Back title="Back" onPress={onBack} />
      <Text style={{ fontSize: 20, fontWeight: "800", color: C.navy }}>Mail</Text>
      {data.mailboxes.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {data.mailboxes.map((b) => (
            <Pressable key={b.id} accessibilityRole="tab" accessibilityState={{ selected: b.id === current.id }} onPress={() => setBox(b.id)}
              style={{ paddingVertical: 7, paddingHorizontal: 12, borderRadius: 99, backgroundColor: b.id === current.id ? C.primary : C.hover }}>
              <Text style={{ color: b.id === current.id ? "#fff" : C.fg, fontWeight: "600" }}>{b.address}{b.unread ? ` (${b.unread})` : ""}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <Chips items={[["inbox", "Inbox"], ["sent", "Sent"], ["archived", "Archived"]]} value={folder} onChange={setFolder} />
      {savedAt && <Muted>{`Offline: as of ${fmtDate(savedAt)}, ${fmtTime(savedAt)}.`}</Muted>}
      {current.canSend && <Button title={`New email from ${current.address}`} onPress={() => setCompose({ mailboxId: current.id })} />}
      {newOnes.map((p) => (
        <Card key={p.id}><Text style={{ fontWeight: "700" }}>{String(p.body.subject)}</Text><Muted>{`To ${String(p.body.to)}`}</Muted><Pill text={p.refused ? "Needs your attention" : "Waiting to send"} tone={p.refused ? "danger" : "warning"} /></Card>
      ))}
      {data.threads.length === 0 ? <Empty title="No conversations here" /> : data.threads.map((t) => (
        <Pressable key={t.id} accessibilityRole="button" onPress={() => setOpen(t.id)}>
          <Card>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <Text numberOfLines={1} style={{ flex: 1, fontWeight: t.unread ? "800" : "600", color: C.fg }}>{t.counterpart}</Text>
              <Muted>{fmtDate(t.at)}</Muted>
            </View>
            <Text numberOfLines={1} style={{ fontWeight: t.unread ? "700" : "500", color: C.fg }}>{t.subject}</Text>
            <Muted>{t.snippet}</Muted>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function usePendingMail(): OutboxItem[] {
  const [items, setItems] = useState(() => readOutbox().filter((x) => x.kind === "mail.send"));
  useEffect(() => onOutboxChange(() => setItems(readOutbox().filter((x) => x.kind === "mail.send"))), []);
  return items;
}

function Conversation({ id, pending, onBack, onReply }: { id: string; pending: OutboxItem[]; onBack: () => void; onReply: (c: { mailboxId: string; threadId: string; to: string; subject: string }) => void }) {
  const { data, error, reload, refreshing, savedAt } = useLoad<MailConversation>(`mail/threads/${id}`);
  const [busy, setBusy] = useState("");
  if (!data) return error ? <View style={{ padding: 16 }}><Back title="Mail" onPress={onBack} /><Failed error={error} reload={reload} /></View> : <Loading />;
  const act = async (op: "archive" | "unarchive") => {
    setBusy(op);
    try { await api(`mail/threads/${id}`, { method: "POST", body: { op } }); onBack(); }
    catch { setBusy(""); }
  };
  const subject = /^re:/i.test(data.subject) ? data.subject : `Re: ${data.subject}`;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      <Back title="Mail" onPress={onBack} />
      <Text style={{ fontSize: 18, fontWeight: "800", color: C.navy }}>{data.subject}</Text>
      <Muted>{`${data.counterpart} · ${data.mailbox}`}</Muted>
      {savedAt && <Muted>{`Offline: as of ${fmtDate(savedAt)}, ${fmtTime(savedAt)}.`}</Muted>}
      {data.messages.map((m) => (
        <Card key={m.id} style={m.incoming ? undefined : { backgroundColor: "#f4f3fe" }}>
          <Text style={{ fontWeight: "700", color: C.fg }}>{m.incoming ? m.from : `${m.sentBy ?? "Hifi"} from ${data.mailbox}`}</Text>
          <Muted>{`${fmtDate(m.at)}, ${fmtTime(m.at)}${m.to.length ? ` · to ${m.to.join(", ")}` : ""}`}</Muted>
          <Text selectable style={{ color: C.fg, fontSize: 15, lineHeight: 21 }}>{m.text}</Text>
          {m.attachments.length > 0 && <Muted>{`Attachments (open on the website): ${m.attachments.join(", ")}`}</Muted>}
          {m.error && <ErrorText>{m.status === "NOT_CONFIGURED" ? "Not sent: email is not connected yet." : `Not sent: ${m.error}`}</ErrorText>}
        </Card>
      ))}
      {pending.map((p) => (
        <Card key={p.id} style={{ backgroundColor: "#fdf8ee" }}>
          <Pill text={p.refused ? "Needs your attention" : "Waiting to send"} tone={p.refused ? "danger" : "warning"} />
          <Text style={{ color: C.fg }}>{String(p.body.text)}</Text>
          {p.refused && <ErrorText>{p.refused}</ErrorText>}
        </Card>
      ))}
      {data.canSend && <Button title="Reply" onPress={() => onReply({ mailboxId: data.mailboxId, threadId: data.id, to: data.counterpart, subject })} />}
      <Button title={data.archived ? "Move back to Inbox" : "Archive"} kind="ghost" busy={!!busy} onPress={() => act(data.archived ? "unarchive" : "archive")} />
    </ScrollView>
  );
}

function Compose({ draft, boxes, onDone }: { draft: { mailboxId: string; threadId?: string; to?: string; subject?: string }; boxes: MailHome["mailboxes"]; onDone: () => void }) {
  const [to, setTo] = useState(draft.to ?? "");
  const [cc, setCc] = useState("");
  const [subject, setSubject] = useState(draft.subject ?? "");
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const from = boxes.find((b) => b.id === draft.mailboxId)?.address ?? "";
  const send = () => {
    if (!to.trim() || !subject.trim() || !text.trim()) { setErr("Add who it is to, a subject and a message."); return; }
    enqueue("mail.send", `Email: ${subject.trim()}`, "mail/send", { mailboxId: draft.mailboxId, threadId: draft.threadId ?? null, to: to.trim(), cc: cc.trim(), subject: subject.trim(), text });
    onDone();
  };
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} keyboardShouldPersistTaps="handled">
      <Back title="Cancel" onPress={onDone} />
      <Text style={{ fontSize: 18, fontWeight: "800", color: C.navy }}>{draft.threadId ? "Reply" : "New email"}</Text>
      {from ? <Muted>{`From ${from}`}</Muted> : null}
      <Text style={{ fontWeight: "600" }}>To</Text>
      <TextInput accessibilityLabel="To" value={to} onChangeText={setTo} editable={!draft.threadId} autoCapitalize="none" keyboardType="email-address" style={input} />
      {!draft.threadId && <><Text style={{ fontWeight: "600" }}>Copy (optional)</Text><TextInput accessibilityLabel="Copy" value={cc} onChangeText={setCc} autoCapitalize="none" keyboardType="email-address" style={input} /></>}
      <Text style={{ fontWeight: "600" }}>Subject</Text>
      <TextInput accessibilityLabel="Subject" value={subject} onChangeText={setSubject} style={input} />
      <Text style={{ fontWeight: "600" }}>Message</Text>
      <TextInput accessibilityLabel="Message" value={text} onChangeText={setText} multiline style={[input, { minHeight: 160, textAlignVertical: "top" }]} />
      <ErrorText>{err}</ErrorText>
      <Button title="Send" onPress={send} />
      <Muted>Without internet it waits on this phone and goes by itself when the signal returns. Attachments: use the website.</Muted>
    </ScrollView>
  );
}
