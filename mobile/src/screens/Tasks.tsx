import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { api, type Task, type TeamTask } from "../api";
import { C, Card, Empty, ErrorText, Loading, Muted, fmtDate } from "../ui";
import { useLoad } from "../useLoad";
import { showToast } from "../toast";
import Week from "./Week";

const STATUSES: [string, string][] = [["TODO", "To do"], ["IN_PROGRESS", "In progress"], ["REVIEW", "Review"], ["DONE", "Done"]];
type Res = { tasks?: Task[]; team?: TeamTask[]; total: number; page: number; pages: number; teamWaiting?: number };

// "3 days", "5 hours": how long the person has held a task handed to them (same wording as the website)
function heldFor(since: string): string {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 60_000));
  if (mins < 60) return "under an hour";
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"}`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? "" : "s"}`;
}

export default function Tasks({ canEdit }: { canEdit: boolean }) {
  const [show, setShow] = useState<"week" | "open" | "done" | "team">("open");
  const [teamCount, setTeamCount] = useState(0);
  const { data, setData, error, refreshing, reload } = useLoad<Res>(`tasks?show=${show === "week" ? "open" : show}`);
  const [msg, setMsg] = useState("");
  const today = new Date().toISOString().slice(0, 10);
  useEffect(() => { if (data?.teamWaiting !== undefined) setTeamCount(data.teamWaiting); }, [data?.teamWaiting]);
  const chips: ["week" | "open" | "done" | "team", string][] = [["open", "Open"], ["week", "My week"], ["done", "Done"], ...(teamCount > 0 || show === "team" ? [["team", `My team · ${teamCount}`] as ["team", string]] : [])];

  async function move(t: Task, status: string) {
    if (status === t.status) return;
    setMsg("");
    try {
      await api(`tasks/${t.id}`, { method: "PATCH", body: { status } });
      showToast(`${t.title}: ${STATUSES.find(([k]) => k === status)?.[1] ?? status}`);
      reload();
    } catch (e) { const m = e instanceof Error ? e.message : "Could not update the task."; setMsg(m); showToast(m, "error"); }
  }

  const bar = (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {chips.map(([k, label]) => (
        <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: show === k }} onPress={() => { if (k !== "week") setData(null); setShow(k); }} style={{ paddingVertical: 6, paddingHorizontal: 14, borderRadius: 99, backgroundColor: show === k ? C.primary : C.hover }}>
          <Text style={{ color: show === k ? "#fff" : C.fg, fontWeight: "600" }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
  if (show === "week") return <View style={{ flex: 1 }}><View style={{ paddingHorizontal: 16, paddingTop: 16 }}>{bar}</View><Week /></View>;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      {bar}
      <ErrorText>{error || msg}</ErrorText>
      {show === "team" ? (!data ? <Loading /> : !data.team || data.team.length === 0 ? <Empty title="Nothing waiting on your team" hint="Tasks you hand to your team appear here until they are done." /> : data.team.map((t) => (
        <Card key={t.id}>
          <Text style={{ fontWeight: "700", color: C.fg }}>{t.title}</Text>
          <Muted>With {t.assignee} · {t.project.name}</Muted>
          <Text style={{ fontSize: 13, color: Date.now() - new Date(t.heldSince).getTime() >= 3 * 86_400_000 ? C.warning : C.muted }}>Held for {heldFor(t.heldSince)} · {STATUSES.find(([k]) => k === t.status)?.[1] ?? t.status}</Text>
        </Card>
      ))) : !data || !data.tasks ? <Loading /> : data.tasks.length === 0 ? <Empty title={show === "done" ? "Nothing finished yet" : "No tasks assigned to you"} hint="Tasks a project manager assigns to you appear here." /> : data.tasks.map((t) => {
        const late = t.status !== "DONE" && t.dueDate && t.dueDate.slice(0, 10) < today;
        return (
          <Card key={t.id}>
            <Text style={{ fontWeight: "700", color: C.fg }}>{t.title}</Text>
            <Muted>{t.project.number ? `${t.project.number} · ` : ""}{t.project.name} · {t.priority.toLowerCase()}</Muted>
            {t.dueDate ? <Text style={{ fontSize: 13, color: late ? C.warning : C.muted }}>{late ? "Overdue · " : "Due "}{fmtDate(t.dueDate)}</Text> : null}
            {t.blocked ? <Text style={{ fontSize: 13, color: C.danger }}>Blocked</Text> : null}
            {canEdit ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
                {STATUSES.map(([k, label]) => (
                  <Pressable key={k} accessibilityRole="button" accessibilityLabel={`Mark ${t.title} as ${label}`} onPress={() => move(t, k)}
                    style={{ paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: t.status === k ? C.primary : C.border, backgroundColor: t.status === k ? C.primary : C.surface }}>
                    <Text style={{ fontSize: 12, color: t.status === k ? "#fff" : C.fg }}>{label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : <Muted>{STATUSES.find(([k]) => k === t.status)?.[1] ?? t.status}</Muted>}
          </Card>
        );
      })}
      {data && data.pages > 1 ? <Muted>Showing the first 25 of {data.total}. Use the website for the full list.</Muted> : null}
    </ScrollView>
  );
}

