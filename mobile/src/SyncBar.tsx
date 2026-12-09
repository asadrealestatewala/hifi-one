import { useEffect, useState } from "react";
import { AppState, Pressable, ScrollView, Text, View } from "react-native";
import { isOnline, onOnlineChange } from "./api";
import { onOutboxChange, removeItem, retryItem, syncAll, syncState, type SyncState } from "./outbox";
import { Back, Button, C, Card, Empty, ErrorText, Muted, fmtDate, fmtTime } from "./ui";

// One line at the top of every screen: offline, how much waits to be sent, and what needs the person's attention.
// It sends the Outbox when the app comes back to the front, every 30 seconds while something waits, and when the signal returns.
export function useSync() {
  const [state, setState] = useState<SyncState>(() => syncState());
  const [online, setOnline] = useState(isOnline());
  useEffect(() => {
    const offOut = onOutboxChange(() => setState(syncState()));
    const offNet = onOnlineChange((on) => { setOnline(on); if (on) void syncAll(); });
    const app = AppState.addEventListener("change", (s) => { if (s === "active") void syncAll(); });
    void syncAll();
    return () => { offOut(); offNet(); app.remove(); };
  }, []);
  useEffect(() => {
    if (state.waiting === 0) return;
    const t = setInterval(() => { if (AppState.currentState === "active") void syncAll(); }, 30_000);
    return () => clearInterval(t);
  }, [state.waiting]);
  return { ...state, offline: !online || state.offline };
}

export function SyncBar({ sync, onOpen }: { sync: ReturnType<typeof useSync>; onOpen: () => void }) {
  const [justDone, setJustDone] = useState(false);
  const [prevWaiting, setPrevWaiting] = useState(sync.waiting);
  useEffect(() => {
    if (prevWaiting > 0 && sync.waiting === 0 && !sync.offline) { setJustDone(true); const t = setTimeout(() => setJustDone(false), 3000); setPrevWaiting(0); return () => clearTimeout(t); }
    setPrevWaiting(sync.waiting);
  }, [sync.waiting, sync.offline, prevWaiting]);
  const need = sync.attention.length;
  let text = "";
  let tone = C.navy;
  if (sync.offline) text = sync.waiting ? `Offline: ${sync.waiting} waiting to send` : "Offline: showing what was saved on this phone";
  else if (sync.sending && sync.waiting) text = `Sending ${sync.waiting}…`;
  else if (sync.waiting) text = `${sync.waiting} waiting to send`;
  else if (justDone) { text = "All synced"; tone = C.success; }
  if (need) text = `${text ? `${text} · ` : ""}${need} need${need === 1 ? "s" : ""} your attention`;
  if (!text) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={text} onPress={onOpen} style={{ backgroundColor: need ? C.danger : tone, paddingVertical: 6, paddingHorizontal: 14 }}>
      <Text style={{ color: "#fff", fontSize: 13, fontWeight: "600" }}>{text}{need || sync.waiting ? "  ›" : ""}</Text>
    </Pressable>
  );
}

// "Needs your attention": what the server refused, with its reason. The person sends it again or removes it from the phone.
export function AttentionScreen({ sync, onBack }: { sync: ReturnType<typeof useSync>; onBack: () => void }) {
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
      <Back title="Back" onPress={onBack} />
      <Text style={{ fontSize: 20, fontWeight: "800", color: C.navy }}>Waiting and needs attention</Text>
      <Muted>{sync.offline ? "This phone is offline. Everything waiting is sent by itself when the signal returns." : sync.waiting ? `${sync.waiting} waiting to send.` : "Nothing is waiting to send."}</Muted>
      {sync.waiting > 0 && !sync.offline && <Button title="Send now" kind="ghost" onPress={() => void syncAll()} busy={sync.sending} />}
      {sync.attention.length === 0
        ? <Empty title="Nothing needs your attention" hint="If the server cannot accept something you did offline, it appears here with the reason." />
        : sync.attention.map((a) => (
          <Card key={a.id}>
            <Text style={{ fontWeight: "700", color: C.fg }}>{a.label}</Text>
            <Muted>{`Saved ${fmtDate(a.savedAt)}, ${fmtTime(a.savedAt)}`}</Muted>
            <ErrorText>{a.reason}</ErrorText>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}><Button title="Try again" kind="ghost" onPress={() => retryItem(a.id)} /></View>
              <View style={{ flex: 1 }}><Button title="Remove" kind="ghost" onPress={() => removeItem(a.id)} /></View>
            </View>
          </Card>
        ))}
    </ScrollView>
  );
}
