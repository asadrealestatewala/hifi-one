// The Projects section: my projects with progress and what is waiting, a project's open tasks (hand to someone on the team),
// client requests to accept as a task or decline, deliverables with the client, and client support requests. The server applies
// the website's rules: project scope, only the project manager decides requests, support.manage to reply.
import { useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { api, type Approvals, type Me, type ProjectDetail, type Projects as Data, type SupportDetail, type SupportList } from "../api";
import { Back, Button, C, Card, Chips, Empty, ErrorText, Failed, H, Loading, Muted, OkText, Pill, fmtDate, fmtTime, input } from "../ui";
import { useLoad } from "../useLoad";
import { showToast } from "../toast";

type Part = "projects" | "support";

export default function Projects({ can }: { can: Me["user"]["can"] }) {
  const parts: [Part, string][] = [...(can.projects ? [["projects", "Projects"] as [Part, string]] : []), ...(can.support ? [["support", "Support"] as [Part, string]] : [])];
  const [part, setPart] = useState<Part>(parts[0]?.[0] ?? "projects");
  const [project, setProject] = useState<string | null>(null);
  const [ticket, setTicket] = useState<string | null>(null);
  if (project) return <ProjectPage id={project} onBack={() => setProject(null)} />;
  if (ticket) return <Ticket id={ticket} onBack={() => setTicket(null)} />;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 10 }}>
        <H>{part === "support" ? "Support" : "Projects"}</H>
        {parts.length > 1 && <Chips items={parts} value={part} onChange={setPart} />}
      </View>
      {part === "projects" && <ProjectList onOpen={setProject} />}
      {part === "support" && <SupportRequests onOpen={setTicket} />}
    </View>
  );
}

function ProjectList({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, error, refreshing, reload } = useLoad<Data>("projects");
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  const t = data.totals;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      {(t.overdue > 0 || t.requests > 0 || t.deliverables > 0) && (
        <Muted>{[t.overdue && `${t.overdue} late task${t.overdue === 1 ? "" : "s"}`, t.requests && `${t.requests} client request${t.requests === 1 ? "" : "s"} waiting`, t.deliverables && `${t.deliverables} with clients for approval`].filter(Boolean).join(" · ")}</Muted>
      )}
      {data.projects.length === 0 ? <Empty title="No open projects" hint="Projects you manage or work on show here." /> : data.projects.map((p) => (
        <Pressable key={p.id} accessibilityRole="button" onPress={() => onOpen(p.id)}>
          <Card>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              {p.color ? <View accessible={false} style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: p.color }} /> : null}
              <Text style={{ fontWeight: "600", color: C.fg, flex: 1 }}>{p.name}</Text>
              {p.status === "ON_HOLD" && <Pill text="On hold" tone="warning" />}
            </View>
            <Muted>{[p.number, p.client, p.deadline ? `due ${fmtDate(p.deadline)}` : null, p.iManage ? "you manage" : null].filter(Boolean).join(" · ")}</Muted>
            <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: p.progress }} style={{ height: 6, borderRadius: 3, backgroundColor: C.hover, overflow: "hidden" }}>
              <View style={{ width: `${p.progress}%`, height: 6, backgroundColor: p.color ?? C.primary }} />
            </View>
            <Muted>{p.done} of {p.tasks} tasks done ({p.progress}%)</Muted>
            <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
              {p.overdue > 0 && <Pill text={`${p.overdue} late`} tone="warning" />}
              {p.requests > 0 && <Pill text={`${p.requests} request${p.requests === 1 ? "" : "s"}`} tone="warning" />}
              {p.deliverables > 0 && <Pill text={`${p.deliverables} with client`} tone="primary" />}
            </View>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function ProjectPage({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, setData, error, refreshing, reload } = useLoad<ProjectDetail>(`projects/${id}`);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [busy, setBusy] = useState("");
  const [picking, setPicking] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;

  async function assign(taskId: string, userId: string | null) {
    setBusy(taskId); setMsg({});
    try {
      const r = await api<ProjectDetail>(`projects/${id}`, { method: "POST", body: { action: "assign", taskId, userId } });
      setData(r); setPicking(null);
      const who = data?.team.find((m) => m.id === userId)?.name;
      showToast(who ? `Handed to ${who}` : r.message ?? "Saved");
    }
    catch (e) { const m = e instanceof Error ? e.message : "Could not save."; setMsg({ error: m }); showToast(m, "error"); }
    setBusy("");
  }
  async function decide(reqId: string, decision: "approve" | "reject") {
    const note = (reasons[reqId] ?? "").trim();
    if (decision === "reject" && note.length < 3) { setMsg({ error: "Write the reason first. The client is told why." }); return; }
    setBusy(reqId + decision); setMsg({});
    try { const r = await api<Approvals>("approvals", { method: "POST", body: { kind: "clientRequests", id: reqId, decision, note } }); setMsg({ ok: r.message }); reload(); }
    catch (e) { setMsg({ error: e instanceof Error ? e.message : "Could not save." }); }
    setBusy("");
  }
  const confirmDecline = (reqId: string, title: string) => Alert.alert("Decline this request?", `${title}\n\nThe client is told with your reason.`, [{ text: "Cancel", style: "cancel" }, { text: "Decline", style: "destructive", onPress: () => decide(reqId, "reject") }]);
  const p = data.project;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} keyboardShouldPersistTaps="handled">
      <Back title="Projects" onPress={onBack} />
      <H>{p.name}</H>
      <Muted>{[p.number, p.client, p.manager ? `managed by ${p.manager}` : null, p.deadline ? `due ${fmtDate(p.deadline)}` : null].filter(Boolean).join(" · ")}</Muted>
      <Muted>{p.done} done · {p.open} open</Muted>
      <OkText>{msg.ok}</OkText>
      <ErrorText>{msg.error}</ErrorText>

      {data.requests.length > 0 && <Text style={{ fontWeight: "700", color: C.fg }}>Client requests</Text>}
      {data.requests.map((r) => (
        <Card key={r.id}>
          <Text style={{ fontWeight: "600", color: C.fg }}>{r.title}</Text>
          {r.details ? <Text style={{ color: C.fg }}>{r.details}</Text> : null}
          <Muted>Asked {fmtDate(r.at)}{r.wantedBy ? ` · wanted by ${fmtDate(r.wantedBy)}` : ""}</Muted>
          {data.canDecideRequests ? (
            <>
              <TextInput value={reasons[r.id] ?? ""} onChangeText={(v) => setReasons({ ...reasons, [r.id]: v })} placeholder="Reason (needed to decline)" maxLength={1000} multiline style={input} accessibilityLabel="Reason for declining" />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}><Button title="Accept as a task" busy={busy === r.id + "approve"} disabled={!!busy} onPress={() => decide(r.id, "approve")} /></View>
                <View style={{ flex: 1 }}><Button title="Decline" kind="ghost" busy={busy === r.id + "reject"} disabled={!!busy} onPress={() => confirmDecline(r.id, r.title)} /></View>
              </View>
            </>
          ) : <Muted>The project manager decides this.</Muted>}
        </Card>
      ))}

      {data.deliverables.length > 0 && <Text style={{ fontWeight: "700", color: C.fg }}>With the client</Text>}
      {data.deliverables.map((d) => (
        <Card key={d.id}>
          <Text style={{ fontWeight: "600", color: C.fg }}>{d.title}{d.version > 1 ? ` (v${d.version})` : ""}</Text>
          <Pill text={d.status === "PENDING" ? "Waiting for approval" : "Changes asked"} tone={d.status === "PENDING" ? "primary" : "warning"} />
          {d.sentAt ? <Muted>Sent {fmtDate(d.sentAt)}</Muted> : null}
        </Card>
      ))}

      <Text style={{ fontWeight: "700", color: C.fg }}>Open tasks</Text>
      {data.tasks.length === 0 ? <Empty title="No open tasks" /> : data.tasks.map((t) => (
        <Card key={t.id}>
          <Text style={{ fontWeight: "600", color: C.fg }}>{t.title}</Text>
          <Muted>{[t.assignee ?? "Not assigned", t.due ? `due ${fmtDate(t.due)}` : null, t.status.replace("_", " ").toLowerCase()].filter(Boolean).join(" · ")}</Muted>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {t.overdue && <Pill text="Late" tone="warning" />}
            {t.blocked && <Pill text="Blocked" tone="warning" />}
            {t.priority === "HIGH" && <Pill text="High priority" tone="warning" />}
          </View>
          {data.canReassign && (picking === t.id ? (
            <View style={{ gap: 6 }}>
              <Muted>Hand to:</Muted>
              {data.team.filter((m) => m.id !== t.assigneeId).map((m) => (
                <Button key={m.id} title={`${m.name}${m.role ? ` (${m.role})` : ""}`} kind="ghost" busy={busy === t.id} disabled={!!busy} onPress={() => assign(t.id, m.id)} />
              ))}
              {data.team.length === 0 && <Muted>Add people to the project team on the website first.</Muted>}
              <Button title="Cancel" kind="ghost" onPress={() => setPicking(null)} />
            </View>
          ) : <Button title="Hand to…" kind="ghost" onPress={() => setPicking(t.id)} />)}
        </Card>
      ))}
    </ScrollView>
  );
}

function SupportRequests({ onOpen }: { onOpen: (id: string) => void }) {
  const [filter, setFilter] = useState<"all" | "mine" | "done">("all");
  const { data, error, refreshing, reload } = useLoad<SupportList>(`support/requests?${filter === "mine" ? "mine=1" : filter === "done" ? "done=1" : ""}`);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      <Chips items={[["all", "Active"], ["mine", data ? `Mine (${data.mine})` : "Mine"], ["done", "Resolved"]]} value={filter} onChange={setFilter} />
      {!data ? (error ? <Failed error={error} reload={reload} /> : <Loading />) : (
        <>
          {data.unassigned > 0 && filter === "all" && <Muted>{data.unassigned} not picked up by anyone yet.</Muted>}
          {data.rows.length === 0 ? <Empty title={filter === "done" ? "Nothing resolved yet" : "No open requests"} hint="Requests clients raise from their portal show here." /> : data.rows.map((r) => (
            <Pressable key={r.id} accessibilityRole="button" onPress={() => onOpen(r.id)}>
              <Card>
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                  <Text style={{ fontWeight: "600", color: C.fg, flex: 1 }}>{r.subject}</Text>
                  <Pill text={r.statusLabel} tone={r.status === "OPEN" ? "warning" : r.status === "WAITING_CLIENT" ? "neutral" : r.status === "IN_PROGRESS" ? "primary" : "success"} />
                </View>
                <Muted>{[r.number, r.client, r.assignee ?? "Not picked up", fmtDate(r.at)].filter(Boolean).join(" · ")}</Muted>
                {r.priority !== "NORMAL" && <Pill text={r.priority === "URGENT" ? "Urgent" : "High"} tone="danger" />}
              </Card>
            </Pressable>
          ))}
        </>
      )}
    </ScrollView>
  );
}

function Ticket({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, setData, error, refreshing, reload } = useLoad<SupportDetail>(`support/requests/${id}`);
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  async function send(payload: object, key: string) {
    setBusy(key); setMsg({});
    try { const r = await api<SupportDetail>(`support/requests/${id}`, { method: "POST", body: payload }); setData(r); setMsg({ ok: r.message }); if (key === "reply") setBody(""); }
    catch (e) { setMsg({ error: e instanceof Error ? e.message : "Could not send." }); }
    setBusy("");
  }
  const r = data.request;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} keyboardShouldPersistTaps="handled">
      <Back title="Support" onPress={onBack} />
      <H>{r.subject}</H>
      <Muted>{[r.number, r.client, `opened ${fmtDate(r.openedAt)}`].filter(Boolean).join(" · ")}</Muted>
      <Pill text={r.statusLabel} tone="primary" />
      {data.messages.map((m) => (
        <Card key={m.id} style={m.internal ? { borderColor: "#f0d9a8", backgroundColor: "#fffaf0" } : m.fromClient ? { backgroundColor: "#f4f3fe" } : undefined}>
          <Muted>{m.by}{m.fromClient ? " (client)" : ""} · {fmtDate(m.at)}, {fmtTime(m.at)}</Muted>
          {m.internal && <Pill text="Internal note, the client cannot see it" tone="warning" />}
          <Text style={{ color: C.fg }}>{m.body}</Text>
        </Card>
      ))}
      <OkText>{msg.ok}</OkText>
      <ErrorText>{msg.error}</ErrorText>
      {data.canManage ? (
        <>
          <TextInput value={body} onChangeText={setBody} placeholder={internal ? "Note for the team only" : "Reply to the client"} multiline maxLength={4000} style={[input, { minHeight: 80 }]} accessibilityLabel="Message" />
          <Chips items={[["client", "Reply to client"], ["internal", "Internal note"]]} value={internal ? "internal" : "client"} onChange={(v) => setInternal(v === "internal")} />
          <Button title={internal ? "Add note" : "Send reply"} busy={busy === "reply"} disabled={!!busy || !body.trim()} onPress={() => send({ op: "reply", body, internal }, "reply")} />
          <Text style={{ fontWeight: "700", color: C.fg, marginTop: 6 }}>Status</Text>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {data.statuses.filter((s) => s.value !== r.status).map((s) => (
              <Button key={s.value} title={s.label} kind="ghost" busy={busy === s.value} disabled={!!busy} onPress={() => send({ op: "status", status: s.value }, s.value)} />
            ))}
          </View>
        </>
      ) : <Muted>You can read support requests. Replying needs the support team&apos;s access.</Muted>}
    </ScrollView>
  );
}
