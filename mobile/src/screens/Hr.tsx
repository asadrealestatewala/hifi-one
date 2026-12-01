// The HR section: today's board, the staff directory with a page per person (attendance, leave, company items),
// and circulars with who has read them. Each part appears only when the role has its permission; the server checks again.
import { useState } from "react";
import { Alert, Linking, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { api, type Board, type CircularDetail, type Circulars, type Me, type People, type Person } from "../api";
import { Back, Button, C, Card, Chips, Empty, ErrorText, Failed, H, Loading, Muted, OkText, Pill, fmtDate, fmtMinutes, input } from "../ui";
import { useLoad } from "../useLoad";
import BoardView from "./Board";

type Part = "today" | "people" | "circulars";

export default function Hr({ can }: { can: Me["user"]["can"] }) {
  const parts: [Part, string][] = [
    ...(can.hrToday ? [["today", "Today"] as [Part, string]] : []),
    ...(can.hrPeople ? [["people", "People"] as [Part, string]] : []),
    ...(can.circulars ? [["circulars", "Circulars"] as [Part, string]] : []),
  ];
  const [part, setPart] = useState<Part>(parts[0]?.[0] ?? "today");
  const [person, setPerson] = useState<string | null>(null);
  const [circular, setCircular] = useState<string | "new" | null>(null);

  if (person) return <PersonPage id={person} onBack={() => setPerson(null)} />;
  if (circular === "new") return <NewCircular onBack={() => setCircular(null)} />;
  if (circular) return <CircularPage id={circular} onBack={() => setCircular(null)} />;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 10 }}>
        <H>HR</H>
        {parts.length > 1 && <Chips items={parts} value={part} onChange={setPart} />}
      </View>
      {part === "today" && <Today onOpen={can.hrPeople ? setPerson : undefined} />}
      {part === "people" && <Directory onOpen={setPerson} />}
      {part === "circulars" && <CircularList onOpen={setCircular} />}
    </View>
  );
}

function Today({ onOpen }: { onOpen?: (id: string) => void }) {
  const { data, error, refreshing, reload } = useLoad<Board>("hr/today");
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      <Muted>{data.today ? `Today, ${fmtDate(`${data.today}T12:00:00Z`)}. Pull down to refresh.` : ""}</Muted>
      <BoardView data={data} onOpen={onOpen} />
    </ScrollView>
  );
}

const digits = (p: string) => p.replace(/[^\d]/g, "");

export function ContactButtons({ phone, email }: { phone: string | null; email: string | null }) {
  if (!phone && !email) return <Muted>No phone or email recorded.</Muted>;
  return (
    <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
      {phone && <Button title="Call" kind="ghost" onPress={() => Linking.openURL(`tel:${phone}`)} />}
      {phone && <Button title="WhatsApp" kind="ghost" onPress={() => Linking.openURL(`https://wa.me/${digits(phone)}`)} />}
      {email && <Button title="Email" kind="ghost" onPress={() => Linking.openURL(`mailto:${email}`)} />}
    </View>
  );
}

function Directory({ onOpen }: { onOpen: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const { data, error, refreshing, reload } = useLoad<People>(`hr/people?q=${encodeURIComponent(query)}&page=${page}`);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} keyboardShouldPersistTaps="handled">
      <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => { setPage(1); setQuery(q.trim()); }} returnKeyType="search" placeholder="Search by name, role or staff number" style={input} accessibilityLabel="Search staff" />
      {!data ? (error ? <Failed error={error} reload={reload} /> : <Loading />) : (
        <>
          <Muted>{data.total === 0 ? "" : `${(data.page - 1) * data.pageSize + 1}–${Math.min(data.page * data.pageSize, data.total)} of ${data.total}`}</Muted>
          {data.people.length === 0 && <Empty title={query ? "Nobody matches" : "No active staff yet"} hint={query ? "Try part of the name." : "Staff records are added on the website."} />}
          {data.people.map((p) => (
            <Pressable key={p.id} accessibilityRole="button" onPress={() => onOpen(p.id)}>
              <Card>
                <Text style={{ fontWeight: "600" }}>{p.name}</Text>
                <Muted>{[p.designation, p.department, p.employeeNo].filter(Boolean).join(" · ")}</Muted>
                <Muted>{p.phone ?? "No phone recorded"}</Muted>
              </Card>
            </Pressable>
          ))}
          {pages > 1 && (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}><Button title="Previous" kind="ghost" disabled={page <= 1} onPress={() => setPage(page - 1)} /></View>
              <View style={{ flex: 1 }}><Button title="Next" kind="ghost" disabled={page >= pages} onPress={() => setPage(page + 1)} /></View>
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

const DAY_TONE: Record<string, "neutral" | "warning" | "danger" | "success" | "primary"> = { LATE: "warning", ABSENT: "danger", PRESENT: "success", OUT: "primary" };

function PersonPage({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, setData, error, refreshing, reload } = useLoad<Person>(`hr/people/${id}`);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [busy, setBusy] = useState("");
  const [cond, setCond] = useState<Record<string, string>>({});
  const [note, setNote] = useState<Record<string, string>>({});
  const [issue, setIssue] = useState("");

  async function post(body: Record<string, string>, key: string) {
    setBusy(key); setMsg({});
    try { const r = await api<Person>(`hr/people/${id}`, { method: "POST", body }); setData(r); setMsg({ ok: r.message }); setIssue(""); }
    catch (e) { setMsg({ error: e instanceof Error ? e.message : "Could not save." }); }
    setBusy("");
  }

  if (!data) return error ? <View style={{ padding: 16 }}><Back title="Back" onPress={onBack} /><Failed error={error} reload={reload} /></View> : <Loading />;
  const t = data.attendance?.totals;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} keyboardShouldPersistTaps="handled">
      <Back title="Back" onPress={onBack} />
      <H>{data.name}</H>
      <Muted>{[data.designation, data.department, data.employeeNo].filter(Boolean).join(" · ")}</Muted>
      {!data.active && <Pill text="Not active" tone="danger" />}
      <OkText>{msg.ok}</OkText>
      <ErrorText>{msg.error}</ErrorText>
      <Card>
        <Text style={{ fontWeight: "700" }}>Contact</Text>
        <Muted>{[data.phone, data.email].filter(Boolean).join(" · ") || "Nothing recorded"}</Muted>
        {data.manager ? <Muted>Reports to {data.manager}</Muted> : null}
        {data.joinDate ? <Muted>Joined {fmtDate(`${data.joinDate}T12:00:00Z`)}</Muted> : null}
        <ContactButtons phone={data.phone} email={data.email} />
      </Card>
      {data.attendance && t && (
        <Card>
          <Text style={{ fontWeight: "700" }}>This month</Text>
          <Muted>{t.present} of {t.expected} working days present · {t.late} late · {t.absent} absent · {t.leave} on leave · {t.out} out for work</Muted>
          <Muted>Worked {fmtMinutes(t.workedMinutes)}{t.lateMinutes ? ` · ${t.lateMinutes} min late in total` : ""}</Muted>
          {data.attendance.days.slice(0, 10).map((d) => (
            <View key={d.date} style={{ flexDirection: "row", alignItems: "center", gap: 6, borderTopWidth: 1, borderColor: C.border, paddingTop: 6 }}>
              <Text style={{ width: 64, color: C.fg }}>{fmtDate(`${d.date}T12:00:00Z`)}</Text>
              <Pill text={d.label} tone={DAY_TONE[d.state] ?? "neutral"} />
              <Muted>{[d.clockIn && `${d.clockIn}–${d.clockOut ?? "open"}`, d.note].filter(Boolean).join(" · ")}</Muted>
            </View>
          ))}
        </Card>
      )}
      <Card>
        <Text style={{ fontWeight: "700" }}>Leave this year</Text>
        {data.leave.length === 0 ? <Muted>No leave types set up.</Muted> : data.leave.map((b) => (
          <Muted key={b.type}>{b.type}: {b.remaining} of {b.allowance} left{b.pending ? ` (${b.pending} waiting)` : ""}</Muted>
        ))}
      </Card>
      {data.items && (
        <Card>
          <Text style={{ fontWeight: "700" }}>Company items ({data.items.held.length})</Text>
          {data.items.held.length === 0 && <Muted>No company items are with {data.name}.</Muted>}
          {data.items.held.map((i) => {
            const c = cond[i.id] ?? i.condition;
            return (
              <View key={i.id} style={{ gap: 6, borderTopWidth: 1, borderColor: C.border, paddingTop: 8 }}>
                <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap", alignItems: "center" }}><Text style={{ fontWeight: "600" }}>{i.name}</Text><Muted>{i.number}</Muted>{!i.confirmed && <Pill text="Receipt not confirmed" tone="warning" />}</View>
                <Muted>Condition it came back in</Muted>
                <Chips items={data.items!.conditions.map((x) => [x.key, x.label] as [string, string])} value={c} onChange={(k) => setCond({ ...cond, [i.id]: k })} />
                <TextInput value={note[i.id] ?? ""} onChangeText={(v) => setNote({ ...note, [i.id]: v })} placeholder={c === "LOST" ? "What happened to it? (needed)" : "Note (optional)"} maxLength={500} style={input} accessibilityLabel="Note" />
                <Button title="Take back" kind="ghost" busy={busy === i.id} disabled={!!busy} onPress={() =>
                  Alert.alert(c === "LOST" ? "Record as not returned?" : "Take this item back?", `${i.name} (${i.number})`, [
                    { text: "Cancel", style: "cancel" },
                    { text: c === "LOST" ? "Record" : "Take back", style: c === "LOST" ? "destructive" : "default", onPress: () => post({ returnAssetId: i.id, condition: c, note: note[i.id] ?? "" }, i.id) },
                  ])} />
              </View>
            );
          })}
          {data.active && (
            <View style={{ gap: 6, borderTopWidth: 1, borderColor: C.border, paddingTop: 8 }}>
              <Text style={{ fontWeight: "600" }}>Issue an item from stock</Text>
              {data.items.stock.length === 0 ? <Muted>Nothing is in stock. Record new items on the website.</Muted> : (
                <>
                  <Chips items={data.items.stock.map((x) => [x.id, `${x.name} (${x.number})`] as [string, string])} value={issue} onChange={setIssue} />
                  <Button title="Issue" disabled={!issue || !!busy} busy={busy === "issue"} onPress={() => post({ issueAssetId: issue }, "issue")} />
                </>
              )}
            </View>
          )}
        </Card>
      )}
      <Muted>Identity documents, CNIC and bank details are kept on the website only.</Muted>
    </ScrollView>
  );
}

function CircularList({ onOpen }: { onOpen: (id: string | "new") => void }) {
  const { data, error, refreshing, reload } = useLoad<Circulars>("hr/circulars");
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      <Button title="New circular" onPress={() => onOpen("new")} />
      {data.sent.length === 0 && <Empty title="No circulars sent yet" hint="Send a notice to everyone or to chosen departments. They get a popup until they confirm they read it." />}
      {data.sent.map((c) => (
        <Pressable key={c.id} accessibilityRole="button" onPress={() => onOpen(c.id)}>
          <Card>
            <Text style={{ fontWeight: "600" }}>{c.title}</Text>
            <Muted>{c.kind} · to {c.to} · {fmtDate(c.at)}</Muted>
            <Muted>Read by {c.read} of {c.recipients}</Muted>
          </Card>
        </Pressable>
      ))}
      {data.sent.length === 20 && <Muted>The 20 most recent. Older circulars are on the website.</Muted>}
    </ScrollView>
  );
}

function CircularPage({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, error, refreshing, reload } = useLoad<CircularDetail>(`hr/circulars/${id}`);
  if (!data) return error ? <View style={{ padding: 16 }}><Back title="Back" onPress={onBack} /><Failed error={error} reload={reload} /></View> : <Loading />;
  const waiting = data.recipients.filter((r) => !r.readAt);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      <Back title="Circulars" onPress={onBack} />
      <H>{data.title}</H>
      <Muted>{fmtDate(data.at)} · read by {data.acknowledged} of {data.recipients.length}</Muted>
      <Card><Text style={{ color: C.fg }}>{data.body}</Text></Card>
      <Card>
        <Text style={{ fontWeight: "700" }}>Not read yet ({waiting.length})</Text>
        {waiting.length === 0 ? <Muted>Everyone has confirmed.</Muted> : waiting.map((r, i) => <Muted key={i}>{r.name}</Muted>)}
      </Card>
      <Card>
        <Text style={{ fontWeight: "700" }}>Read ({data.acknowledged})</Text>
        {data.recipients.filter((r) => r.readAt).map((r, i) => <Muted key={i}>{r.name} · {fmtDate(r.readAt!)}</Muted>)}
      </Card>
    </ScrollView>
  );
}

function NewCircular({ onBack }: { onBack: () => void }) {
  const { data } = useLoad<Circulars>("hr/circulars");
  const [kind, setKind] = useState("GENERAL");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [depts, setDepts] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});

  const send = () => {
    if (!title.trim() || !body.trim()) { setMsg({ error: "Write a title and the text." }); return; }
    const to = depts.length && data ? data.departments.filter((d) => depts.includes(d.id)).map((d) => d.name).join(", ") : "all staff";
    Alert.alert("Send this circular?", `To ${to}. Everyone gets a notification and a popup until they confirm.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Send", onPress: async () => {
        setBusy(true); setMsg({});
        try { const r = await api<Circulars>("hr/circulars", { method: "POST", body: { kind, title, body, departmentIds: depts } }); setMsg({ ok: r.message }); setTitle(""); setBody(""); setDepts([]); }
        catch (e) { setMsg({ error: e instanceof Error ? e.message : "Could not send." }); }
        setBusy(false);
      } },
    ]);
  };
  if (!data) return <Loading />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} keyboardShouldPersistTaps="handled">
      <Back title="Circulars" onPress={onBack} />
      <H>New circular</H>
      <OkText>{msg.ok}</OkText>
      <ErrorText>{msg.error}</ErrorText>
      <Muted>Kind</Muted>
      <Chips items={data.kinds.map((k) => [k.key, k.label] as [string, string])} value={kind} onChange={setKind} />
      <Muted>Title</Muted>
      <TextInput value={title} onChangeText={setTitle} maxLength={120} style={input} accessibilityLabel="Title" />
      <Muted>Text</Muted>
      <TextInput value={body} onChangeText={setBody} maxLength={4000} multiline style={[input, { minHeight: 120, textAlignVertical: "top" }]} accessibilityLabel="Circular text" />
      <Muted>Send to {depts.length ? "these departments" : "all staff"}. Tap departments to narrow it down.</Muted>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {data.departments.map((d) => {
          const on = depts.includes(d.id);
          return (
            <Pressable key={d.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => setDepts(on ? depts.filter((x) => x !== d.id) : [...depts, d.id])} style={{ paddingVertical: 7, paddingHorizontal: 14, borderRadius: 99, backgroundColor: on ? C.primary : C.hover }}>
              <Text style={{ color: on ? "#fff" : C.fg, fontWeight: "600" }}>{on ? "✓ " : ""}{d.name}</Text>
            </Pressable>
          );
        })}
      </View>
      <Button title="Send circular" busy={busy} onPress={send} />
      <Muted>Attachments, roles and chosen people are on the website.</Muted>
    </ScrollView>
  );
}
