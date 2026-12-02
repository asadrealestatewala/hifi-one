// The Sales section: today's follow-ups and goal, my leads (managers: everyone's), a lead's page to call, log the result, set the next
// follow-up and move the stage, adding a lead, and for the onboarding team the demo requests to book. The server applies the website's
// rules (record scope, duplicates, Closed Won through approval) to every action.
import { useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { api, type Demos, type LeadDetail, type LeadList, type LeadRow, type Me, type SalesToday } from "../api";
import { Back, Button, C, Card, Chips, Empty, ErrorText, Failed, H, Loading, Muted, OkText, Pill, fmtDate, fmtTime, input } from "../ui";
import { useLoad } from "../useLoad";

type Part = "today" | "leads" | "demos";

export default function Sales({ can }: { can: Me["user"]["can"] }) {
  const parts: [Part, string][] = [["today", "Today"], ["leads", can.salesTeam ? "All leads" : "My leads"], ...(can.demos ? [["demos", "Demos"] as [Part, string]] : [])];
  const [part, setPart] = useState<Part>("today");
  const [lead, setLead] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  if (lead) return <LeadPage id={lead} canEdit={!!can.editLeads} onBack={() => setLead(null)} />;
  if (adding) return <NewLead onBack={() => setAdding(false)} onCreated={(id) => { setAdding(false); setLead(id); }} />;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 10 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <H>Sales</H>
          {can.editLeads && <Pressable accessibilityRole="button" onPress={() => setAdding(true)} hitSlop={8}><Text style={{ color: C.primary, fontWeight: "700" }}>+ Add lead</Text></Pressable>}
        </View>
        <Chips items={parts} value={part} onChange={setPart} />
      </View>
      {part === "today" && <Today onOpen={setLead} openDemos={() => setPart("demos")} />}
      {part === "leads" && <Leads onOpen={setLead} />}
      {part === "demos" && <DemoList />}
    </View>
  );
}

const when = (iso: string) => `${fmtDate(iso)}, ${fmtTime(iso)}`;

function LeadCard({ l, onOpen }: { l: LeadRow; onOpen: (id: string) => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => onOpen(l.id)}>
      <Card>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ fontWeight: "600", color: C.fg, flex: 1 }}>{l.name}{l.company ? ` · ${l.company}` : ""}</Text>
          <Pill text={l.stage.name} tone={l.stage.isWon ? "success" : l.stage.isLost ? "neutral" : "primary"} />
        </View>
        <Muted>
          {l.nextFollowUp ? `Follow up ${fmtDate(l.nextFollowUp)}` : "No follow-up set"}{l.owner && !l.mine ? ` · ${l.owner}` : ""}
        </Muted>
        {l.overdue && <Pill text="Overdue" tone="danger" />}
      </Card>
    </Pressable>
  );
}

function Today({ onOpen, openDemos }: { onOpen: (id: string) => void; openDemos: () => void }) {
  const { data, error, refreshing, reload } = useLoad<SalesToday>("sales");
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      {data.goal.length > 0 && (
        <Card>
          <Text style={{ fontWeight: "700", color: C.fg }}>Today&apos;s goal</Text>
          {data.goal.map((g) => (
            <View key={g.metric} style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ color: C.fg }}>{g.label}</Text>
              <Text style={{ color: g.target !== null && g.done >= g.target ? C.success : C.fg, fontWeight: "600" }}>{g.done}{g.target !== null ? ` / ${g.target}` : ""}</Text>
            </View>
          ))}
        </Card>
      )}
      {data.demosWaiting ? (
        <Card>
          <Muted>{data.demosWaiting} demo request{data.demosWaiting === 1 ? "" : "s"} waiting to be booked.</Muted>
          <Button title="Open demos" kind="ghost" onPress={openDemos} />
        </Card>
      ) : null}
      <Text style={{ fontWeight: "700", color: C.fg }}>Follow-ups due</Text>
      {data.followUps.length === 0 ? <Empty title="Nothing due today" hint="Leads whose follow-up date is today or past show here." /> : data.followUps.map((l) => <LeadCard key={l.id} l={l} onOpen={onOpen} />)}
      {data.team && (
        <>
          <Text style={{ fontWeight: "700", color: C.fg, marginTop: 6 }}>Team today</Text>
          {data.team.length === 0 ? <Empty title="No activity yet today" /> : data.team.map((t) => (
            <Card key={t.userId}>
              <Text style={{ fontWeight: "600", color: C.fg }}>{t.name}</Text>
              <Muted>{t.calls} calls ({t.connected} connected) · {t.meetings} meetings · {t.openLeads} open leads</Muted>
              <Muted>{t.conversionsThisMonth} won this month{t.overdueFollowUps ? ` · ${t.overdueFollowUps} follow-ups overdue` : ""}</Muted>
            </Card>
          ))}
        </>
      )}
    </ScrollView>
  );
}

function Leads({ onOpen }: { onOpen: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [show, setShow] = useState<"open" | "all">("open");
  const { data, error, refreshing, reload } = useLoad<LeadList>(`sales/leads?q=${encodeURIComponent(query)}&page=${page}${show === "all" ? "&closed=1" : ""}`);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} keyboardShouldPersistTaps="handled">
      <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => { setPage(1); setQuery(q.trim()); }} placeholder="Search name, company, phone or email" returnKeyType="search" style={input} accessibilityLabel="Search leads" />
      <Chips items={[["open", "Open"], ["all", "All, with closed"]]} value={show} onChange={(v) => { setShow(v); setPage(1); }} />
      {!data ? (error ? <Failed error={error} reload={reload} /> : <Loading />) : data.rows.length === 0 ? (
        <Empty title={query ? "No leads match" : "No open leads"} hint={query ? "Try part of the name or the last digits of the phone." : "Leads assigned to you show here."} />
      ) : (
        <>
          <Muted>{(data.page - 1) * data.size + 1}–{(data.page - 1) * data.size + data.rows.length} of {data.total}{show === "open" ? " open leads" : " leads"}</Muted>
          {data.rows.map((l) => <LeadCard key={l.id} l={l} onOpen={onOpen} />)}
          <View style={{ flexDirection: "row", gap: 8 }}>
            {data.page > 1 && <Button title="Previous" kind="ghost" onPress={() => setPage(data.page - 1)} />}
            {data.page * data.size < data.total && <Button title="Next" kind="ghost" onPress={() => setPage(data.page + 1)} />}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const OUTCOME_LABEL: Record<string, string> = { NO_ANSWER: "No answer", VOICEMAIL: "Voicemail", CONNECTED: "Connected", WRONG_NUMBER: "Wrong number", NOT_INTERESTED: "Not interested" };
const KIND_LABEL: Record<string, string> = { CALL: "Call", EMAIL: "Email", MEETING: "Meeting", FOLLOW_UP: "Follow-up", PROPOSAL: "Proposal", APPOINTMENT: "Appointment", WHATSAPP: "WhatsApp", NOTE: "Note", STAGE_CHANGE: "Stage", CREATED: "Created" };
type Next = "none" | "tomorrow" | "3days" | "week";
const nextDate = (n: Next) => { if (n === "none") return null; const d = new Date(); d.setDate(d.getDate() + (n === "tomorrow" ? 1 : n === "3days" ? 3 : 7)); d.setHours(10, 0, 0, 0); return d.toISOString(); };
const digits = (p: string) => p.replace(/[^\d]/g, "");

function LeadPage({ id, canEdit, onBack }: { id: string; canEdit: boolean; onBack: () => void }) {
  const { data, setData, error, reload } = useLoad<LeadDetail>(`sales/leads/${id}`);
  const [kind, setKind] = useState<"CALL" | "WHATSAPP" | "MEETING" | "NOTE">("CALL");
  const [outcome, setOutcome] = useState("CONNECTED");
  const [body, setBody] = useState("");
  const [next, setNext] = useState<Next>("none");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function send(payload: Record<string, unknown>) {
    setBusy(true); setErr(""); setMsg("");
    try { const d = await api<LeadDetail>(`sales/leads/${id}`, { method: "POST", body: payload }); setData(d); setMsg(d.message ?? "Saved."); setBody(""); setNext("none"); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not save."); }
    setBusy(false);
  }

  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  const l = data.lead;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      <Back title="Sales" onPress={onBack} />
      <H>{l.name}</H>
      <Muted>L-{l.number}{l.company ? ` · ${l.company}` : ""}{l.owner ? ` · ${l.owner}` : ""}</Muted>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Pill text={l.stage.name} tone="primary" />
        {data.waitingForWon && <Pill text="Closed Won waiting for approval" tone="warning" />}
      </View>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {l.phone && <Button title="Call" kind="ghost" onPress={() => Linking.openURL(`tel:${l.phone}`)} />}
        {l.phone && <Button title="WhatsApp" kind="ghost" onPress={() => Linking.openURL(`https://wa.me/${digits(l.phone!)}`)} />}
        {l.email && <Button title="Email" kind="ghost" onPress={() => Linking.openURL(`mailto:${l.email}`)} />}
      </View>
      <Card>
        {[["Phone", l.phone], ["Email", l.email], ["City", [l.city, l.country].filter(Boolean).join(", ")], ["Interested in", l.serviceInterest], ["Source", l.source], ["Deal value", l.dealValue ? `${l.currency} ${l.dealValue}` : null], ["Next follow-up", l.nextFollowUp ? when(l.nextFollowUp) : null]]
          .filter(([, v]) => v).map(([k, v]) => <Text key={k as string} style={{ color: C.fg }}><Text style={{ color: C.muted }}>{k}: </Text>{v}</Text>)}
      </Card>

      {canEdit && !l.clientId && (
        <Card>
          <Text style={{ fontWeight: "700", color: C.fg }}>Log what happened</Text>
          <Chips items={[["CALL", "Call"], ["WHATSAPP", "WhatsApp"], ["MEETING", "Meeting"], ["NOTE", "Note"]]} value={kind} onChange={setKind} />
          {kind === "CALL" && <Chips items={Object.entries(OUTCOME_LABEL) as [string, string][]} value={outcome} onChange={setOutcome} />}
          <TextInput value={body} onChangeText={setBody} placeholder="What was said (optional)" multiline maxLength={2000} style={[input, { minHeight: 70 }]} accessibilityLabel="Note" />
          <Muted>Next follow-up</Muted>
          <Chips items={[["none", "Keep as is"], ["tomorrow", "Tomorrow"], ["3days", "In 3 days"], ["week", "Next week"]]} value={next} onChange={setNext} />
          <Button title="Save" busy={busy} onPress={() => send({ action: "log", kind, outcome: kind === "CALL" ? outcome : undefined, body, nextFollowUp: nextDate(next) })} />
        </Card>
      )}
      <ErrorText>{err}</ErrorText>
      <OkText>{msg}</OkText>

      {canEdit && !l.clientId && (
        <Card>
          <Text style={{ fontWeight: "700", color: C.fg }}>Move to stage</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {data.stages.filter((s) => s.id !== l.stage.id).map((s) => (
              <Pressable key={s.id} accessibilityRole="button" disabled={busy} onPress={() => send({ action: "stage", stageId: s.id })} style={{ paddingVertical: 7, paddingHorizontal: 12, borderRadius: 99, borderWidth: 1, borderColor: s.isWon ? C.success : s.isLost ? C.border : C.primary }}>
                <Text style={{ color: s.isWon ? C.success : s.isLost ? C.muted : C.primary, fontWeight: "600" }}>{s.name}</Text>
              </Pressable>
            ))}
          </View>
          <Muted>Closed Won goes to a sales manager for approval unless you can approve it yourself.</Muted>
        </Card>
      )}
      {l.clientId && <Muted>This lead is now a client. Its work continues on the website.</Muted>}

      <Text style={{ fontWeight: "700", color: C.fg }}>History</Text>
      {data.activities.length === 0 ? <Muted>Nothing logged yet.</Muted> : data.activities.map((a) => (
        <Card key={a.id}>
          <Muted>{when(a.createdAt)}{a.by ? ` · ${a.by}` : ""}</Muted>
          <Text style={{ color: C.fg, fontWeight: "600" }}>{KIND_LABEL[a.kind] ?? a.kind}{a.outcome ? `: ${OUTCOME_LABEL[a.outcome] ?? a.outcome}` : ""}</Text>
          {a.body ? <Text style={{ color: C.fg }}>{a.body}</Text> : null}
        </Card>
      ))}
    </ScrollView>
  );
}

function NewLead({ onBack, onCreated }: { onBack: () => void; onCreated: (id: string) => void }) {
  const [f, setF] = useState({ name: "", company: "", phone: "", email: "", city: "", serviceInterest: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [dup, setDup] = useState<{ leadId: string | null; canConfirm: boolean } | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  async function save(confirmDuplicate = false) {
    setBusy(true); setErr(""); setDup(null);
    try { const r = await api<{ leadId: string }>("sales/leads", { method: "POST", body: { ...f, confirmDuplicate } }); onCreated(r.leadId); }
    catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save.");
      const d = (e as { data?: { duplicate?: { leadId: string | null; canConfirm: boolean } } }).data?.duplicate;
      if (d) setDup(d);
    }
    setBusy(false);
  }
  const field = (k: keyof typeof f, label: string, extra: object = {}) => (
    <View style={{ gap: 4 }}>
      <Text style={{ color: C.fg, fontWeight: "600" }}>{label}</Text>
      <TextInput value={f[k]} onChangeText={set(k)} style={input} accessibilityLabel={label} {...extra} />
    </View>
  );
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      <Back title="Sales" onPress={onBack} />
      <H>Add a lead</H>
      {field("name", "Name")}
      {field("company", "Business")}
      {field("phone", "Phone", { keyboardType: "phone-pad" })}
      {field("email", "Email", { keyboardType: "email-address", autoCapitalize: "none" })}
      {field("city", "City")}
      {field("serviceInterest", "Interested in")}
      <ErrorText>{err}</ErrorText>
      {dup?.canConfirm && <Button title="Add it anyway" kind="ghost" busy={busy} onPress={() => save(true)} />}
      <Button title="Add lead" busy={busy} disabled={f.name.trim().length < 2} onPress={() => save()} />
      <Muted>The lead is assigned to you and starts in the first stage. A phone or email that already belongs to a lead is caught, as on the website.</Muted>
    </ScrollView>
  );
}

function DemoList() {
  const [tab, setTab] = useState<"requested" | "scheduled">("requested");
  const { data, setData, error, refreshing, reload } = useLoad<Demos>(`sales/demos?tab=${tab}`);
  const [open, setOpen] = useState<string | null>(null);
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} keyboardShouldPersistTaps="handled">
      <Chips items={[["requested", `To book (${data.counts.requested})`], ["scheduled", `Booked (${data.counts.scheduled})`]]} value={tab} onChange={(t) => { setTab(t); setOpen(null); }} />
      {data.message ? <OkText>{data.message}</OkText> : null}
      {data.rows.length === 0 ? <Empty title={tab === "requested" ? "No demo requests waiting" : "No demos booked"} /> : data.rows.map((d) => (
        <Card key={d.id}>
          <Text style={{ fontWeight: "600", color: C.fg }}>{d.business.name}</Text>
          <Muted>{[d.product, d.business.contact, d.business.city].filter(Boolean).join(" · ")}</Muted>
          <Muted>{d.scheduledAt ? `Booked for ${when(d.scheduledAt)}${d.trainer ? ` with ${d.trainer}` : ""}` : `Asked ${fmtDate(d.requestedAt)} by ${d.requestedBy}`}</Muted>
          {d.business.phone && <Button title="Call" kind="ghost" onPress={() => Linking.openURL(`tel:${d.business.phone}`)} />}
          {open === d.id ? <BookDemo id={d.id} trainers={data.trainers} onDone={(n) => { setData(n); setOpen(null); }} /> : <Button title={d.scheduledAt ? "Move" : "Book"} onPress={() => setOpen(d.id)} />}
        </Card>
      ))}
    </ScrollView>
  );
}

function BookDemo({ id, trainers, onDone }: { id: string; trainers: { id: string; name: string }[]; onDone: (d: Demos) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i + 1); return d; });
  const [day, setDay] = useState(days[0].toISOString().slice(0, 10));
  const [time, setTime] = useState("11:00");
  const [mode, setMode] = useState("ON_SITE");
  const [trainer, setTrainer] = useState(trainers[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function book() {
    setBusy(true); setErr("");
    const [y, m, d] = day.split("-").map(Number);
    const [h, min] = time.split(":").map(Number);
    const at = new Date(y, m - 1, d, h, min).toISOString(); // the phone's own clock and zone
    try { onDone(await api<Demos>(`sales/demos/${id}`, { method: "POST", body: { scheduledAt: at, mode, trainerId: trainer || null } })); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not book."); }
    setBusy(false);
  }
  return (
    <View style={{ gap: 8 }}>
      <Chips items={days.map((d) => [d.toISOString().slice(0, 10), d.toLocaleDateString([], { weekday: "short", day: "numeric" })] as [string, string])} value={day} onChange={setDay} />
      <Chips items={["10:00", "11:00", "12:00", "14:00", "15:00", "16:00", "17:00"].map((t) => [t, t] as [string, string])} value={time} onChange={setTime} />
      <Chips items={[["ON_SITE", "At the business"], ["ONLINE", "Online"]]} value={mode} onChange={setMode} />
      {trainers.length > 1 && <Chips items={trainers.map((t) => [t.id, t.name] as [string, string])} value={trainer} onChange={setTrainer} />}
      <ErrorText>{err}</ErrorText>
      <Button title="Book demo" busy={busy} onPress={book} />
    </View>
  );
}
