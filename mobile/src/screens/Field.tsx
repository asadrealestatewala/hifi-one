// The Field section. An agent logs each visit with photos (visiting card, premises) and the place they stood, read once when the visit is
// saved; nobody is tracked between visits. Visits are kept on the phone and sent when there is a signal. Managers see every agent's day.
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { useCallback, useEffect, useState } from "react";
import { Image, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import type { FieldToday, Me } from "../api";
import { newRef, queueVisit, readQueue, removeVisit, type QueuedPhoto, type QueuedVisit } from "../fieldQueue";
import { outboxChanged, syncAll } from "../outbox";
import { Back, Button, C, Card, Chips, Empty, ErrorText, Failed, H, Loading, Muted, OkText, Pill, fmtTime } from "../ui";
import { useLoad } from "../useLoad";
import { input } from "../ui";

type Revisit = { id: string; name: string; phone: string | null; address: string | null };

export default function Field({ can }: { can: Me["user"]["can"] }) {
  // Works offline: the day's target, revisits and outcomes come from the phone's last copy; new visits wait in the queue
  const { data, error, refreshing, reload, savedAt } = useLoad<FieldToday>("field");
  const [logging, setLogging] = useState<Revisit | "new" | null>(null);
  const [queue, setQueue] = useState<QueuedVisit[]>(() => readQueue());
  const [syncMsg, setSyncMsg] = useState("");
  const [part, setPart] = useState<"mine" | "team">(can.fieldCapture ? "mine" : "team");

  const sync = useCallback(async () => {
    const before = readQueue().filter((v) => !v.refused).length;
    const r = await syncAll();
    setQueue(readQueue());
    const waiting = readQueue().filter((v) => !v.refused).length;
    const sent = Math.max(0, before - waiting);
    setSyncMsg(r.offline && waiting ? `${waiting} visit${waiting === 1 ? "" : "s"} saved on this phone. They will be sent when you have a signal.` : sent ? `${sent} visit${sent === 1 ? "" : "s"} sent.` : "");
    if (sent) reload();
  }, [reload]);
  useEffect(() => { sync(); }, [sync]);

  if (logging) return <VisitForm outcomes={data?.outcomes ?? []} revisit={logging === "new" ? null : logging} onBack={() => setLogging(null)} onSaved={() => { setLogging(null); setQueue(readQueue()); outboxChanged(); sync(); }} />;
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  const label = (o: string) => data.outcomes.find((x) => x.value === o)?.label ?? o;
  const m = data.mine;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { reload(); sync(); }} />}>
      <H>Field</H>
      {m && data.team && <Chips items={[["mine", "My day"], ["team", "Team"]]} value={part} onChange={setPart} />}
      {part === "mine" && m && (
        <>
          <Card>
            <Text style={{ fontSize: 28, fontWeight: "800", color: m.done >= m.target ? C.success : C.fg }}>{m.done} / {m.target}</Text>
            <Muted>Businesses visited today{m.product ? ` for ${m.product}` : ""}.</Muted>
            {queue.filter((v) => !v.refused).length > 0 && <Muted>{`Plus ${queue.filter((v) => !v.refused).length} saved on this phone, not yet sent.`}</Muted>}
            {savedAt && <Muted>{`Offline: figures as of ${fmtTime(savedAt)}.`}</Muted>}
          </Card>
          <Button title={`Log a visit${m.businessLabel ? ` to a ${m.businessLabel.toLowerCase()}` : ""}`} onPress={() => setLogging("new")} />
          {(queue.length > 0 || syncMsg) && (
            <Card>
              {syncMsg ? <Muted>{syncMsg}</Muted> : null}
              {queue.filter((v) => !v.refused).length > 0 && <Button title={`Send ${queue.filter((v) => !v.refused).length} waiting now`} kind="ghost" onPress={sync} />}
              {queue.filter((v) => v.refused).map((v) => (
                <View key={v.id} style={{ gap: 4 }}>
                  <Text style={{ color: C.fg, fontWeight: "600" }}>{v.business}</Text>
                  <ErrorText>{v.refused}</ErrorText>
                  <Button title="Remove from this phone" kind="ghost" onPress={() => { removeVisit(v.id); setQueue(readQueue()); }} />
                </View>
              ))}
            </Card>
          )}
          {m.revisits.length > 0 && <Text style={{ fontWeight: "700", color: C.fg }}>Go back to</Text>}
          {m.revisits.map((p) => (
            <Pressable key={p.id} accessibilityRole="button" onPress={() => setLogging(p)}>
              <Card>
                <Text style={{ fontWeight: "600", color: C.fg }}>{p.name}</Text>
                <Muted>{[p.address, p.lastOutcome ? label(p.lastOutcome) : null].filter(Boolean).join(" · ")}</Muted>
              </Card>
            </Pressable>
          ))}
          <Text style={{ fontWeight: "700", color: C.fg }}>Today&apos;s visits</Text>
          {m.visits.length === 0 ? <Empty title="No visits yet today" /> : m.visits.map((v) => (
            <Card key={v.id}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <Text style={{ fontWeight: "600", color: C.fg, flex: 1 }}>{v.business}</Text>
                <Muted>{fmtTime(v.at)}</Muted>
              </View>
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                <Pill text={label(v.outcome)} tone={v.outcome === "DEMO_REQUESTED" || v.outcome === "INTERESTED" ? "success" : "neutral"} />
                {v.needsDetails && <Pill text="Needs phone or email" tone="warning" />}
                {!v.located && <Pill text="No location" tone="warning" />}
                <Pill text={`${v.photos} photo${v.photos === 1 ? "" : "s"}`} />
              </View>
            </Card>
          ))}
        </>
      )}
      {part === "team" && data.team && (
        data.team.length === 0 ? <Empty title="No visits logged today" /> : data.team.map((t) => (
          <Card key={t.agentId}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontWeight: "600", color: C.fg }}>{t.agentName}</Text>
              <Text style={{ fontWeight: "700", color: t.visits >= t.target ? C.success : C.fg }}>{t.visits} / {t.target}</Text>
            </View>
            <Muted>{t.interested} interested · {t.demosRequested} demos asked{t.noLocation ? ` · ${t.noLocation} without location` : ""}</Muted>
          </Card>
        ))
      )}
    </ScrollView>
  );
}

const NEEDS_FOLLOW_UP = new Set(["INTERESTED", "OWNER_ABSENT", "NOT_AVAILABLE", "CLOSED"]);

function VisitForm({ outcomes, revisit, onBack, onSaved }: { outcomes: FieldToday["outcomes"]; revisit: Revisit | null; onBack: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: revisit?.name ?? "", ownerName: "", phone: revisit?.phone ?? "", email: "", address: revisit?.address ?? "", city: "", note: "" });
  const [outcome, setOutcome] = useState(outcomes[0]?.value ?? "INTERESTED");
  const [followUp, setFollowUp] = useState<"none" | "tomorrow" | "week">("none");
  const [photos, setPhotos] = useState<QueuedPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  async function snap(category: QueuedPhoto["category"]) {
    setErr("");
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return setErr("Allow the camera in the phone's settings to add photos.");
    const r = await ImagePicker.launchCameraAsync({ quality: 0.6, allowsEditing: false });
    if (!r.canceled && r.assets[0]) setPhotos((p) => [...p, { uri: r.assets[0].uri, category }].slice(0, 6));
  }

  async function save() {
    if (f.name.trim().length < 2) return setErr("Enter the business name.");
    setBusy(true); setErr("");
    // the place is read once, now; if the phone cannot tell within 10 seconds the visit is saved without it
    let lat = "", lng = "", acc = "";
    try {
      const p = await Location.requestForegroundPermissionsAsync();
      if (p.granted) {
        const pos = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), new Promise<null>((r) => setTimeout(() => r(null), 10_000))]);
        if (pos) { lat = String(pos.coords.latitude); lng = String(pos.coords.longitude); acc = pos.coords.accuracy != null ? String(Math.round(pos.coords.accuracy)) : ""; }
      }
    } catch { /* saved without location */ }
    const fu = followUp === "none" ? "" : (() => { const d = new Date(); d.setDate(d.getDate() + (followUp === "tomorrow" ? 1 : 7)); return d.toISOString().slice(0, 10); })();
    queueVisit({
      id: newRef(), savedAt: new Date().toISOString(), business: f.name.trim(), photos,
      fields: { ...(revisit ? { prospectId: revisit.id } : {}), ...f, outcome, followUpOn: fu, visitedAt: new Date().toISOString(), lat, lng, accuracyM: acc },
    });
    setBusy(false);
    onSaved();
  }

  const field = (k: keyof typeof f, label: string, extra: object = {}) => (
    <View style={{ gap: 4 }}>
      <Text style={{ color: C.fg, fontWeight: "600" }}>{label}</Text>
      <TextInput value={f[k]} onChangeText={set(k)} style={input} accessibilityLabel={label} {...extra} />
    </View>
  );
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      <Back title="Field" onPress={onBack} />
      <H>{revisit ? `Visit to ${revisit.name}` : "Log a visit"}</H>
      {!revisit && field("name", "Business name")}
      {field("ownerName", "Owner or person you met")}
      {field("phone", "Phone", { keyboardType: "phone-pad" })}
      {field("email", "Email", { keyboardType: "email-address", autoCapitalize: "none" })}
      {!revisit && field("address", "Address")}
      {!revisit && field("city", "City")}
      <Text style={{ color: C.fg, fontWeight: "600" }}>What happened</Text>
      <Chips items={outcomes.map((o) => [o.value, o.label] as [string, string])} value={outcome} onChange={setOutcome} />
      {NEEDS_FOLLOW_UP.has(outcome) && (
        <>
          <Text style={{ color: C.fg, fontWeight: "600" }}>Go back</Text>
          <Chips items={[["none", "Not set"], ["tomorrow", "Tomorrow"], ["week", "Next week"]]} value={followUp} onChange={setFollowUp} />
        </>
      )}
      {field("note", "Note", { multiline: true })}
      <Text style={{ color: C.fg, fontWeight: "600" }}>Photos</Text>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {photos.map((p, i) => (
          <Pressable key={p.uri} accessibilityRole="button" accessibilityLabel={`Remove photo ${i + 1}`} onPress={() => setPhotos(photos.filter((_, j) => j !== i))}>
            <Image source={{ uri: p.uri }} style={{ width: 72, height: 72, borderRadius: 8 }} />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Button title="Visiting card" kind="ghost" disabled={photos.length >= 6} onPress={() => snap("VISITING_CARD")} />
        <Button title="Premises" kind="ghost" disabled={photos.length >= 6} onPress={() => snap("PREMISES")} />
      </View>
      <ErrorText>{err}</ErrorText>
      <Button title="Save visit" busy={busy} onPress={save} />
      <Muted>Your location is read once, when you save, to show where the visit happened. It is not tracked at other times. Without a signal the visit waits on this phone and is sent later.</Muted>
      <OkText>{""}</OkText>
    </ScrollView>
  );
}
