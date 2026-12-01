import { RefreshControl, ScrollView, Text, View } from "react-native";
import type { Me, Section } from "../api";
import { SECTION_INFO, sortSections } from "../sections";
import { Button, Card, Failed, H, Loading, Muted, fmtTime } from "../ui";
import { useLoad } from "../useLoad";

export type HomeTarget = "tasks" | "time" | "approvals" | Section;

export default function Home({ go, onLoaded }: { go: (t: HomeTarget) => void; onLoaded?: (me: Me) => void }) {
  const { data, error, refreshing, reload } = useLoad<Me>("me", onLoaded);
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  const stat = (label: string, value: number, warn?: boolean) => (
    <Card style={{ flex: 1 }}><Text style={{ fontSize: 24, fontWeight: "800", color: warn && value ? "#c0392b" : "#161a33" }}>{value}</Text><Muted>{label}</Muted></Card>
  );
  const waiting = data.approvals?.waiting ?? 0;
  const sections = sortSections(data.user.sections ?? []);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      <H>Hello, {data.user.name.split(" ")[0]}</H>
      <Muted>{data.user.roles.join(", ") || "Staff"} · {data.today}</Muted>
      {waiting > 0 && (
        <Card>
          <Text style={{ fontWeight: "700" }}>{waiting} waiting for your decision</Text>
          <Muted>Leave, requests and other approvals, oldest first.</Muted>
          <Button title="Open approvals" onPress={() => go("approvals")} />
        </Card>
      )}
      <View style={{ flexDirection: "row", gap: 10 }}>{stat("Open tasks", data.tasks.open)}{stat("Due today", data.tasks.dueToday)}{stat("Overdue", data.tasks.overdue, true)}</View>
      {data.user.can.attendance && (
        <Card>
          <Text style={{ fontWeight: "700" }}>Attendance</Text>
          <Muted>{data.clockedIn ? `Clocked in at ${fmtTime(data.clockedIn.since)} (${data.clockedIn.mode.toLowerCase()})${data.clockedIn.onBreak ? " · on break" : ""}` : "You are not clocked in."}</Muted>
          <Button title={data.clockedIn ? "Open attendance" : "Clock in"} kind={data.clockedIn ? "ghost" : "primary"} onPress={() => go("time")} />
        </Card>
      )}
      {sections.map((k) => (
        <Card key={k}>
          <Text style={{ fontWeight: "700" }}>{SECTION_INFO[k].label}</Text>
          <Muted>{SECTION_INFO[k].blurb}</Muted>
          <Button title={`Open ${SECTION_INFO[k].label}`} kind="ghost" onPress={() => go(k)} />
        </Card>
      ))}
      {data.user.can.leave && data.pendingLeave ? <Muted>{data.pendingLeave} of your leave request(s) waiting for approval.</Muted> : null}
    </ScrollView>
  );
}
