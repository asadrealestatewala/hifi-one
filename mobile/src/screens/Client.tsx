// The client area: what a client of Hifi sees in the app. The same data and rules as the web client portal; the server
// decides everything from the signed-in client's own record.
import { useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { api, type ClientApprovals, type ClientHome, type ClientInvoice, type ClientProject, type ClientProjectDetail, type ClientRequest, type ClientRequestDetail } from "../api";
import { Button, C, Card, Empty, ErrorText, H, Loading, Muted, fmtDate } from "../ui";
import { useLoad } from "../useLoad";

const STATUS: Record<string, string> = {
  TODO: "To do", IN_PROGRESS: "In progress", REVIEW: "In review", DONE: "Done", ACTIVE: "Active", ON_HOLD: "On hold", COMPLETED: "Completed", PLANNING: "Planning",
  ISSUED: "Due", PARTIALLY_PAID: "Partly paid", PAID: "Paid", CREDITED: "Credited",
  OPEN: "Open", WAITING_CLIENT: "Waiting for you", RESOLVED: "Resolved", CLOSED: "Closed",
};
const label = (s: string) => STATUS[s] ?? s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

function Failed({ error, reload }: { error: string; reload: () => void }) {
  return <View style={{ padding: 16, gap: 10 }}><ErrorText>{error}</ErrorText><Button title="Try again" onPress={reload} /></View>;
}

function Back({ onPress, title }: { onPress: () => void; title: string }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={{ paddingVertical: 6 }}><Text style={{ color: C.primary, fontWeight: "600" }}>‹ {title}</Text></Pressable>;
}

function Bar({ value }: { value: number }) {
  return (
    <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: value }} style={{ height: 6, borderRadius: 3, backgroundColor: C.hover, overflow: "hidden" }}>
      <View style={{ width: `${value}%`, height: 6, backgroundColor: C.primary }} />
    </View>
  );
}

function Thread({ items }: { items: { id: string; body: string; at: string; author: string; mine: boolean }[] }) {
  return (
    <View style={{ gap: 6 }}>
      {items.map((m) => (
        <View key={m.id} style={{ alignSelf: m.mine ? "flex-end" : "flex-start", maxWidth: "88%", backgroundColor: m.mine ? "#ecebfd" : C.hover, borderRadius: 10, padding: 10 }}>
          <Text style={{ color: C.fg }}>{m.body}</Text>
          <Muted>{m.mine ? "You" : m.author} · {fmtDate(m.at)}</Muted>
        </View>
      ))}
    </View>
  );
}

function Reply({ placeholder, onSend }: { placeholder: string; onSend: (body: string) => Promise<void> }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <View style={{ gap: 6 }}>
      <TextInput value={body} onChangeText={setBody} placeholder={placeholder} multiline style={input} accessibilityLabel={placeholder} />
      <ErrorText>{err}</ErrorText>
      <Button title="Send" kind="ghost" busy={busy} disabled={!body.trim()} onPress={async () => {
        setBusy(true); setErr("");
        try { await onSend(body); setBody(""); } catch (e) { setErr(e instanceof Error ? e.message : "Could not send."); }
        setBusy(false);
      }} />
    </View>
  );
}

// ---------- Home ----------
export function ClientHomeScreen({ go, onSignOut }: { go: (tab: "projects" | "approvals" | "requests" | "inbox") => void; onSignOut: () => void }) {
  const home = useLoad<ClientHome>("client/home");
  const inv = useLoad<{ invoices: ClientInvoice[] }>("client/invoices");
  const reload = () => { home.reload(); inv.reload(); };
  const d = home.data;
  if (!d) return home.error ? <Failed error={home.error} reload={reload} /> : <Loading />;
  const stat = (lbl: string, value: number, onPress: () => void) => (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ flex: 1 }}><Card><Text style={{ fontSize: 24, fontWeight: "800", color: C.fg }}>{value}</Text><Muted>{lbl}</Muted></Card></Pressable>
  );
  const invoices = inv.data?.invoices ?? [];
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={home.refreshing} onRefresh={reload} />}>
      <H>{d.clientName}</H>
      {d.manager ? <Muted>Your project manager: {d.manager.name}</Muted> : null}
      <View style={{ flexDirection: "row", gap: 10 }}>
        {stat("Active projects", d.activeProjects, () => go("projects"))}
        {stat("Waiting for you", d.approvalsWaiting, () => go("approvals"))}
        {stat("Open requests", d.openRequests, () => go("requests"))}
      </View>
      <Card>
        <Text style={{ fontWeight: "700" }}>Outstanding</Text>
        {d.outstanding.length === 0 ? <Muted>Nothing due. Thank you.</Muted> : d.outstanding.map((o) => <Text key={o} style={{ fontSize: 20, fontWeight: "800", color: C.fg }}>{o}</Text>)}
      </Card>
      <Text style={{ fontWeight: "700", marginTop: 4 }}>Invoices</Text>
      {inv.error ? <ErrorText>{inv.error}</ErrorText> : !inv.data ? <Loading /> : invoices.length === 0 ? <Empty title="No invoices yet" /> : invoices.slice(0, 20).map((i) => (
        <Card key={i.id}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
            <Text style={{ fontWeight: "600" }}>{i.number ?? "Invoice"}</Text>
            <Text style={{ color: i.owed ? C.danger : C.muted, fontWeight: "600" }}>{i.owed ? `${i.balance} due` : label(i.status)}</Text>
          </View>
          <Muted>Total {i.total}{i.dueDate ? ` · due ${fmtDate(i.dueDate)}` : ""}</Muted>
        </Card>
      ))}
      {invoices.length > 20 ? <Muted>Older invoices are in the client portal on the website.</Muted> : null}
      <Card>
        <Text style={{ fontWeight: "700" }}>Inbox</Text>
        <Muted>{d.unread ? `${d.unread} unread` : "Nothing unread."}</Muted>
        <Button title="Open inbox" kind="ghost" onPress={() => go("inbox")} />
      </Card>
      <Button title="Sign out" kind="ghost" onPress={onSignOut} />
    </ScrollView>
  );
}

// ---------- Projects ----------
export function ClientProjectsScreen() {
  const [open, setOpen] = useState<string | null>(null);
  const list = useLoad<{ projects: ClientProject[] }>("client/projects");
  if (open) return <ProjectDetail id={open} back={() => { setOpen(null); list.reload(); }} />;
  if (!list.data) return list.error ? <Failed error={list.error} reload={list.reload} /> : <Loading />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.reload} />}>
      <H>Your projects</H>
      {list.data.projects.length === 0 ? <Empty title="No projects yet" hint="Projects we run for you appear here with their progress." /> : list.data.projects.map((p) => (
        <Pressable key={p.id} accessibilityRole="button" onPress={() => setOpen(p.id)}>
          <Card>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}><Text style={{ fontWeight: "700", flex: 1 }}>{p.name}</Text><Muted>{label(p.status)}</Muted></View>
            <Bar value={p.progress} />
            <Muted>{p.progress}% done{p.deadline ? ` · deadline ${fmtDate(p.deadline)}` : ""}</Muted>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function ProjectDetail({ id, back }: { id: string; back: () => void }) {
  const { data, error, refreshing, reload } = useLoad<{ project: ClientProjectDetail }>(`client/projects/${id}`);
  if (!data) return error ? <View style={{ padding: 16, gap: 10 }}><Back onPress={back} title="Projects" /><ErrorText>{error}</ErrorText></View> : <Loading />;
  const p = data.project;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} keyboardShouldPersistTaps="handled">
      <Back onPress={back} title="Projects" />
      <H>{p.name}</H>
      <Muted>{label(p.status)}{p.manager ? ` · managed by ${p.manager}` : ""}{p.deadline ? ` · deadline ${fmtDate(p.deadline)}` : ""}</Muted>
      <Bar value={p.progress} />
      <Muted>{p.progress}% done</Muted>
      {p.scope ? <Card><Text style={{ fontWeight: "700" }}>Scope</Text><Text style={{ color: C.fg }}>{p.scope}</Text></Card> : null}
      <Text style={{ fontWeight: "700", marginTop: 4 }}>Work shared with you</Text>
      {p.tasks.length === 0 ? <Empty title="Nothing shared yet" hint="Your project manager shares the main steps here as the work moves." /> : p.tasks.map((t) => (
        <Card key={t.id}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}><Text style={{ fontWeight: "600", flex: 1 }}>{t.title}</Text><Muted>{label(t.status)}</Muted></View>
          {t.dueDate ? <Muted>Due {fmtDate(t.dueDate)}</Muted> : null}
          {t.comments.length > 0 ? <Thread items={t.comments} /> : null}
          <Reply placeholder="Comment for the team" onSend={async (body) => { await api(`client/projects/${p.id}`, { method: "POST", body: { taskId: t.id, body } }); await reload(); }} />
        </Card>
      ))}
    </ScrollView>
  );
}

// ---------- Approvals ----------
export function ClientApprovalsScreen() {
  const { data, error, refreshing, reload } = useLoad<ClientApprovals>("client/approvals");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  async function send(body: object, key: string, ok: string) {
    setBusy(key); setMsg(null);
    try { await api("client/approvals", { method: "POST", body }); setMsg({ kind: "ok", text: ok }); await reload(); }
    catch (e) { setMsg({ kind: "error", text: e instanceof Error ? e.message : "Could not save." }); }
    setBusy("");
  }
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  const none = data.deliverables.length === 0 && data.posts.length === 0;
  const decide = (type: "deliverable" | "post", id: string) => (
    <View style={{ gap: 6 }}>
      <TextInput value={notes[id] ?? ""} onChangeText={(v) => setNotes({ ...notes, [id]: v })} placeholder="What should change? (needed for changes)" multiline style={input} accessibilityLabel="Your comments" />
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}><Button title="Approve" busy={busy === `${id}:approve`} onPress={() => send({ type, id, decision: "approve", note: notes[id] ?? "" }, `${id}:approve`, "Approved. Thank you.")} /></View>
        <View style={{ flex: 1 }}><Button title="Request changes" kind="ghost" busy={busy === `${id}:changes`} onPress={() => send({ type, id, decision: "changes", note: notes[id] ?? "" }, `${id}:changes`, "Thank you, we will send a new version.")} /></View>
      </View>
    </View>
  );
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} keyboardShouldPersistTaps="handled">
      <H>Waiting for you</H>
      <Muted>Approve the work, or tell us what to change and we will send a new version.</Muted>
      {msg ? (msg.kind === "error" ? <ErrorText>{msg.text}</ErrorText> : <Text style={{ color: "#1e7e4a" }}>{msg.text}</Text>) : null}
      {none ? <Empty title="Nothing waiting for you" hint="New work for your approval appears here, and you get an alert." /> : null}
      {data.deliverables.map((d) => (
        <Card key={d.id}>
          <Text style={{ fontWeight: "700" }}>{d.title}</Text>
          <Muted>{d.project} · version {d.version}{d.sentAt ? ` · sent ${fmtDate(d.sentAt)}` : ""}</Muted>
          {d.description ? <Text style={{ color: C.fg }}>{d.description}</Text> : null}
          {d.link ? <Button title="Open to review" kind="ghost" onPress={() => Linking.openURL(d.link!)} /> : null}
          {decide("deliverable", d.id)}
        </Card>
      ))}
      {data.posts.length > 0 ? (
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
          <Text style={{ fontWeight: "700" }}>Social posts ({data.posts.length})</Text>
          {data.posts.length > 1 ? <Button title="Approve all" kind="ghost" busy={busy === "all"} onPress={() => send({ approveAllPosts: true }, "all", "All posts approved. Thank you.")} /> : null}
        </View>
      ) : null}
      {data.posts.map((p) => (
        <Card key={p.id}>
          <Text style={{ fontWeight: "700" }}>{p.title}</Text>
          <Muted>{p.platforms.map(label).join(", ")} · {label(p.postType)}{p.plannedDate ? ` · ${fmtDate(p.plannedDate)}${p.plannedTime ? ` ${p.plannedTime}` : ""}` : ""}</Muted>
          <Text style={{ color: C.fg }}>{p.copy}</Text>
          {p.hashtags ? <Muted>{p.hashtags}</Muted> : null}
          {decide("post", p.id)}
        </Card>
      ))}
    </ScrollView>
  );
}

// ---------- Requests ----------
export function ClientRequestsScreen() {
  const [open, setOpen] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const list = useLoad<{ requests: ClientRequest[] }>("client/requests");
  if (open) return <RequestDetail id={open} back={() => { setOpen(null); list.reload(); }} />;
  if (writing) return <NewRequest back={() => setWriting(false)} created={(id) => { setWriting(false); setOpen(id); }} />;
  if (!list.data) return list.error ? <Failed error={list.error} reload={list.reload} /> : <Loading />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.reload} />}>
      <H>Requests</H>
      <Muted>Ask your account team for a change, a fix or anything else. They are told straight away.</Muted>
      <Button title="New request" onPress={() => setWriting(true)} />
      {list.data.requests.length === 0 ? <Empty title="No requests yet" /> : list.data.requests.map((r) => (
        <Pressable key={r.id} accessibilityRole="button" onPress={() => setOpen(r.id)}>
          <Card>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}><Text style={{ fontWeight: "600", flex: 1 }}>{r.subject}</Text><Muted>{label(r.status)}</Muted></View>
            <Muted>{r.number} · updated {fmtDate(r.updatedAt)}{r.priority === "HIGH" ? " · urgent" : ""}</Muted>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function NewRequest({ back, created }: { back: () => void; created: (id: string) => void }) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} keyboardShouldPersistTaps="handled">
      <Back onPress={back} title="Requests" />
      <H>New request</H>
      <Card>
        <Text style={lbl}>Subject</Text>
        <TextInput value={subject} onChangeText={setSubject} maxLength={160} style={input} accessibilityLabel="Subject" />
        <Text style={lbl}>What do you need?</Text>
        <TextInput value={body} onChangeText={setBody} multiline style={[input, { minHeight: 100 }]} accessibilityLabel="What do you need?" />
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: urgent }} onPress={() => setUrgent(!urgent)} style={{ flexDirection: "row", gap: 8, alignItems: "center", paddingVertical: 6 }}>
          <View style={{ width: 20, height: 20, borderRadius: 4, borderWidth: 1, borderColor: urgent ? C.primary : C.border, backgroundColor: urgent ? C.primary : C.surface }} />
          <Text style={{ color: C.fg }}>This is urgent</Text>
        </Pressable>
        <ErrorText>{err}</ErrorText>
        <Button title="Send request" busy={busy} disabled={!subject.trim() || !body.trim()} onPress={async () => {
          setBusy(true); setErr("");
          try { const r = await api<{ id: string }>("client/requests", { method: "POST", body: { subject, body, priority: urgent ? "HIGH" : "NORMAL" } }); created(r.id); }
          catch (e) { setErr(e instanceof Error ? e.message : "Could not send."); }
          setBusy(false);
        }} />
      </Card>
    </ScrollView>
  );
}

function RequestDetail({ id, back }: { id: string; back: () => void }) {
  const { data, error, refreshing, reload } = useLoad<{ request: ClientRequestDetail }>(`client/requests/${id}`);
  if (!data) return error ? <View style={{ padding: 16, gap: 10 }}><Back onPress={back} title="Requests" /><ErrorText>{error}</ErrorText></View> : <Loading />;
  const r = data.request;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} keyboardShouldPersistTaps="handled">
      <Back onPress={back} title="Requests" />
      <H>{r.subject}</H>
      <Muted>{r.number} · {label(r.status)}</Muted>
      <Card><Thread items={r.messages} /></Card>
      {r.status === "CLOSED" ? <Muted>This request is closed. Open a new one if you need anything else.</Muted> : (
        <Reply placeholder="Write a reply" onSend={async (body) => { await api(`client/requests/${r.id}`, { method: "POST", body: { body } }); await reload(); }} />
      )}
    </ScrollView>
  );
}

const lbl = { fontSize: 13, fontWeight: "600" as const, color: C.fg };
const input = { borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 10, fontSize: 15, color: C.fg, backgroundColor: C.bg };
