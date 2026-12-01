// My team: a manager's direct reports today, with their open and overdue work. Their requests are decided in Approvals.
import { RefreshControl, ScrollView } from "react-native";
import type { Board } from "../api";
import { Button, Card, Empty, Failed, H, Loading, Muted } from "../ui";
import { useLoad } from "../useLoad";
import BoardView from "./Board";

export default function Team({ openApprovals }: { openApprovals: () => void }) {
  const { data, error, refreshing, reload } = useLoad<Board>("team");
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      <H>My team</H>
      {!data.size ? (
        <Empty title="Nobody reports to you yet" hint="A person's manager is set on their staff record. Ask HR to set you as the manager of the people you look after." />
      ) : (
        <>
          <Muted>{data.size} {data.size === 1 ? "person reports" : "people report"} to you. Pull down to refresh.</Muted>
          {data.waiting ? (
            <Card>
              <Muted>{data.waiting} leave or off-site request{data.waiting === 1 ? "" : "s"} from your team waiting for you.</Muted>
              <Button title="Open approvals" kind="ghost" onPress={openApprovals} />
            </Card>
          ) : null}
          <BoardView data={data} />
        </>
      )}
    </ScrollView>
  );
}
