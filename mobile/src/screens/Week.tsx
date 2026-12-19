import { useRef, useState } from "react";
import { Animated, PanResponder, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { api } from "../api";
import { C, Card, ErrorText, Loading, Muted, Pill } from "../ui";
import { useLoad } from "../useLoad";
import { showToast } from "../toast";

type WTask = {
  id: string; title: string; status: string; hours: number | null; due: string | null; dueLate: boolean; afterDue: boolean; planned: string | null; carried: boolean;
  project: { id: string; name: string; color: string };
};
type WDay = { date: string; working: boolean; holiday: string | null; away: boolean; today: boolean; capacityHours: number; plannedHours: number; tasks: WTask[] };
type WeekRes = { from: string; to: string; prev: string; next: string; days: WDay[]; tray: WTask[]; trayTotal: number; plannedHours: number; capacityHours: number };

const TRAY = "tray";
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const short = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString([], { weekday: "short", timeZone: "UTC" });
const h = (n: number) => `${n % 1 === 0 ? n : n.toFixed(1)} h`;

// My week (1.4.0): the same plan as the website. Press and hold a card, then drag it onto another day; or tap "Plan" and pick
// a day. Planning never changes the due date. React Native's own touch handling only, so it ships as an automatic update.
export default function Week() {
  const [week, setWeek] = useState<string | null>(null);
  const { data, setData, error, refreshing, reload } = useLoad<WeekRes>(`week${week ? `?week=${week}` : ""}`);
  const [open, setOpen] = useState<string | null>(null); // the card whose day picker is open
  const [dragId, setDragId] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const zones = useRef(new Map<string, { y: number; h: number }>()); // each section's place on screen
  type Measurable = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void };
  const refs = useRef(new Map<string, Measurable | null>());
  const scrollY = useRef(0);

  async function plan(t: WTask, date: string | null) {
    setOpen(null);
    if (date === t.planned) return;
    try {
      const d = await api<WeekRes>("week", { method: "POST", body: { taskId: t.id, date, week: data?.from } });
      setData(d);
      showToast(date ? `Planned for ${day(date)}` : "Moved to To plan");
    } catch (e) { showToast(e instanceof Error ? e.message : "Could not plan the task.", "error"); }
  }

  const measure = () => {
    for (const [k, v] of refs.current) v?.measureInWindow((_x, y, _w, hh) => zones.current.set(k, { y, h: hh }));
  };
  const zoneAt = (pageY: number) => {
    for (const [k, z] of zones.current) if (pageY >= z.y && pageY <= z.y + z.h) return k;
    return null;
  };

  if (!data) return <View style={{ padding: 16 }}>{error ? <ErrorText>{error}</ErrorText> : <Loading />}</View>;
  const keys = [{ key: TRAY, label: "Not planned" }, ...data.days.map((d) => ({ key: d.date, label: `${short(d.date)}${d.today ? " (today)" : ""}` }))];
  const all = [...data.tray, ...data.days.flatMap((d) => d.tasks)];

  const card = (t: WTask) => (
    <DragCard key={t.id} task={t} disabled={t.status === "DONE"}
      onStart={() => { measure(); setDragId(t.id); setOpen(null); }}
      onMove={(y) => setOverKey(zoneAt(y))}
      onEnd={(y) => { const k = zoneAt(y); setDragId(null); setOverKey(null); if (k) plan(t, k === TRAY ? null : k); }}>
      <Text style={{ fontSize: 12, color: C.muted }} numberOfLines={1}><Text style={{ color: t.project.color }}>● </Text>{t.project.name}</Text>
      <Text style={{ fontWeight: "700", color: C.fg, textDecorationLine: t.status === "DONE" ? "line-through" : "none" }}>{t.title}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        {t.hours !== null ? <Pill text={h(t.hours)} /> : null}
        {t.status === "IN_PROGRESS" ? <Pill text="In progress" tone="primary" /> : null}
        {t.due && t.status !== "DONE" ? <Pill text={`${t.dueLate ? "Overdue" : "Due"} ${day(t.due)}${t.afterDue && !t.dueLate ? " · after due" : ""}`} tone={t.dueLate || t.afterDue ? "warning" : "neutral"} /> : null}
        {t.carried && t.planned && t.planned < data.from ? <Pill text={`From ${short(t.planned)}`} tone="warning" /> : null}
        {t.status !== "DONE" ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Plan ${t.title}`} onPress={() => setOpen(open === t.id ? null : t.id)} style={{ marginLeft: "auto", paddingVertical: 4, paddingHorizontal: 10 }}>
            <Text style={{ color: C.primary, fontWeight: "600" }}>Plan</Text>
          </Pressable>
        ) : null}
      </View>
      {open === t.id ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {keys.map((k) => (
            <Pressable key={k.key} accessibilityRole="button" onPress={() => plan(t, k.key === TRAY ? null : k.key)}
              style={{ paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: (t.planned ?? TRAY) === k.key ? C.primary : C.border, backgroundColor: (t.planned ?? TRAY) === k.key ? C.primary : C.surface }}>
              <Text style={{ fontSize: 12, color: (t.planned ?? TRAY) === k.key ? "#fff" : C.fg }}>{k.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </DragCard>
  );

  const section = (key: string, title: string, sub: string | null, tasks: WTask[], extra?: string) => (
    <View key={key} ref={(r) => { refs.current.set(key, r as unknown as Measurable | null); }} collapsable={false}
      style={{ gap: 8, padding: 10, borderRadius: 16, backgroundColor: overKey === key ? "#fdecec" : key === TRAY ? "#f1f3f6" : "#eef3fb", borderWidth: overKey === key ? 2 : 0, borderColor: C.primary }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
        <Text style={{ fontWeight: "800", color: C.fg }}>{title}</Text>
        {sub ? <Text style={{ fontSize: 12, color: C.muted }}>{sub}</Text> : null}
      </View>
      {extra ? <Muted>{extra}</Muted> : null}
      {tasks.length === 0 ? <Muted>{key === TRAY ? "Everything is planned." : "Nothing planned."}</Muted> : tasks.map(card)}
    </View>
  );

  return (
    <ScrollView scrollEnabled={!dragId} onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; }} scrollEventThrottle={64}
      contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous week" onPress={() => { setData(null); setWeek(data.prev); }} style={{ padding: 8 }}><Text style={{ color: C.primary, fontWeight: "700" }}>‹</Text></Pressable>
        <Text style={{ fontWeight: "700", color: C.fg }}>{day(data.from)} to {day(data.to)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Next week" onPress={() => { setData(null); setWeek(data.next); }} style={{ padding: 8 }}><Text style={{ color: C.primary, fontWeight: "700" }}>›</Text></Pressable>
      </View>
      <Muted>{h(data.plannedHours)} planned of {h(data.capacityHours)} you can work. Press and hold a task to drag it, or tap Plan.</Muted>
      <ErrorText>{error}</ErrorText>
      {section(TRAY, "To plan", String(data.trayTotal), data.tray, data.trayTotal > data.tray.length ? `Showing the first ${data.tray.length}.` : undefined)}
      {data.days.filter((d) => d.today || d.working || d.tasks.length > 0 || d.holiday).map((d) => {
        const planned = d.tasks.reduce((n, t) => n + (t.hours ?? 0), 0);
        const note = d.holiday ?? (d.away ? "On leave" : !d.working ? "Day off" : undefined);
        const over = d.capacityHours > 0 ? planned > d.capacityHours : planned > 0;
        return section(d.date, `${day(d.date)}${d.today ? " · Today" : ""}`, d.capacityHours > 0 || planned > 0 ? `${h(planned)} of ${h(d.capacityHours)}${over ? " · too much" : ""}` : null, d.tasks, note);
      })}
      {all.length === 0 ? <Muted>No open tasks are assigned to you.</Muted> : null}
    </ScrollView>
  );
}

// A card that lifts after a press and hold and follows the finger until it is let go.
function DragCard({ children, disabled, onStart, onMove, onEnd }: { task: WTask; children: React.ReactNode; disabled: boolean; onStart: () => void; onMove: (pageY: number) => void; onEnd: (pageY: number) => void }) {
  const dy = useRef(new Animated.Value(0)).current;
  const live = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lifted, setLifted] = useState(false);
  const cb = useRef({ onStart, onMove, onEnd });
  cb.current = { onStart, onMove, onEnd };
  const stop = (pageY: number | null) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const was = live.current;
    live.current = false;
    setLifted(false);
    dy.setValue(0);
    if (was && pageY !== null) cb.current.onEnd(pageY);
  };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponderCapture: () => {
      if (disabled) return false;
      timer.current = setTimeout(() => { live.current = true; setLifted(true); cb.current.onStart(); }, 350);
      return false;
    },
    onMoveShouldSetPanResponderCapture: (_e, g) => {
      if (live.current) return true;
      if (Math.abs(g.dy) > 8 || Math.abs(g.dx) > 8) { if (timer.current) clearTimeout(timer.current); timer.current = null; }
      return false;
    },
    onPanResponderTerminationRequest: () => !live.current,
    onPanResponderMove: (_e, g) => { if (live.current) { dy.setValue(g.dy); cb.current.onMove(g.moveY); } },
    onPanResponderRelease: (_e, g) => stop(g.moveY),
    onPanResponderTerminate: () => stop(null),
  })).current;
  return (
    <Animated.View {...pan.panHandlers} onTouchEnd={() => { if (!live.current) stop(null); }}
      style={{ transform: [{ translateY: dy }], zIndex: lifted ? 10 : 0, elevation: lifted ? 8 : 0, opacity: disabled ? 0.6 : 1 }}>
      <Card style={lifted ? { borderColor: C.primary, borderWidth: 2 } : undefined}>{children}</Card>
    </Animated.View>
  );
}
