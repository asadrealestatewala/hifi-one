// Today's state of a group of people: HR's whole company, or a manager's own reports. Shared by HR and My team.
import { Pressable, Text, View } from "react-native";
import type { Board as Data, BoardPerson } from "../api";
import { C, Card, Empty, Muted, Pill } from "../ui";

const TONE: Record<string, "neutral" | "warning" | "danger" | "success" | "primary"> = { LATE: "warning", ABSENT: "danger", UPCOMING: "neutral", PRESENT: "success", OUT: "primary", LEAVE: "neutral", OFF: "neutral", HOLIDAY: "neutral" };
const TILES: [string, string][] = [["late", "Late"], ["absent", "Absent"], ["notIn", "Not in yet"], ["in", "In"], ["out", "Out for work"], ["leave", "On leave"]];

function Row({ p, onOpen }: { p: BoardPerson; onOpen?: (id: string) => void }) {
  const detail = [
    p.department,
    p.clockIn ? `in ${p.clockIn}${p.clockOut ? `, out ${p.clockOut}` : ""}` : null,
    p.lateMinutes ? `${p.lateMinutes} min late` : null,
    p.note,
  ].filter(Boolean).join(" · ");
  const body = (
    <View style={{ paddingVertical: 8, gap: 3, borderTopWidth: 1, borderColor: C.border }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <Text style={{ fontWeight: "600", color: C.fg }}>{p.name}</Text>
        <Pill text={p.stateLabel} tone={TONE[p.state] ?? "neutral"} />
        {p.onBreak && <Pill text="On break" tone="warning" />}
      </View>
      {detail ? <Muted>{detail}</Muted> : null}
      <Muted>{p.openTasks} open task{p.openTasks === 1 ? "" : "s"}{p.overdueTasks ? `, ${p.overdueTasks} overdue` : ""}</Muted>
    </View>
  );
  return onOpen ? <Pressable accessibilityRole="button" accessibilityHint="Opens their page" onPress={() => onOpen(p.id)}>{body}</Pressable> : body;
}

export default function BoardView({ data, onOpen }: { data: Data; onOpen?: (id: string) => void }) {
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {TILES.map(([k, label]) => (
          <Card key={k} style={{ width: "31%", padding: 10, gap: 2 }}>
            <Text style={{ fontSize: 22, fontWeight: "800", color: (k === "absent" || k === "late") && data.counts[k] ? C.danger : C.fg }}>{data.counts[k] ?? 0}</Text>
            <Muted>{label}</Muted>
          </Card>
        ))}
      </View>
      {data.onBreak ? <Muted>{data.onBreak} on a break right now.</Muted> : null}
      {data.groups.length === 0 ? <Empty title="Nobody to show" hint="Active staff with a staff record appear here." /> : data.groups.map((g) => (
        <Card key={g.key}>
          <Text style={{ fontWeight: "700" }}>{g.label} ({g.people.length})</Text>
          {g.people.map((p) => <Row key={p.id} p={p} onOpen={onOpen} />)}
        </Card>
      ))}
    </View>
  );
}
