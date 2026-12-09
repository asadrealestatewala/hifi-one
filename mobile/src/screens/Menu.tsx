import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useLoad } from "../useLoad";
import { Button, C, Card, Failed, Loading, Muted, Pill } from "../ui";
import { setComputerOnly, type AppMenu, type MenuItem } from "../web";
import WebPage from "./WebPage";

// Every website screen the person may open, grouped as on the website and chosen on the server from their permissions.
// A screen opens inside the app as the website page, signed in; computer-only screens say so. `open` lets other screens
// (an Inbox notice with a link) open a page here.
export default function Menu({ open, onOpened, onSignOut, onMenu }: { open?: string | null; onOpened?: () => void; onSignOut: () => void; onMenu?: (m: AppMenu) => void }) {
  const { data, error, refreshing, reload } = useLoad<AppMenu>("menu", (m) => { setComputerOnly(m.computerOnly); onMenu?.(m); });
  const [page, setPage] = useState<MenuItem | null>(null);
  useEffect(() => { if (open) { setPage({ label: "", path: open }); onOpened?.(); } }, [open, onOpened]);

  if (page) return <WebPage key={page.path} path={page.path} title={page.label} onBack={() => setPage(null)} />;
  if (!data) return error ? <Failed error={error} reload={reload} /> : <Loading />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      {data.groups.map((g) => (
        <View key={g.id} style={{ gap: 6 }}>
          <Text accessibilityRole="header" style={{ fontSize: 13, fontWeight: "700", color: C.muted, textTransform: "uppercase" }}>{g.title}</Text>
          <Card style={{ paddingVertical: 4 }}>
            {g.items.map((i, n) => (
              <Pressable key={i.path} accessibilityRole="button" accessibilityHint={i.computerOnly ? "Opens on a computer only" : undefined} onPress={() => setPage(i)}
                style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 12, borderTopWidth: n ? 1 : 0, borderColor: C.border }}>
                <Text style={{ flex: 1, fontSize: 15, color: i.computerOnly ? C.muted : C.fg }}>{i.label}</Text>
                {i.computerOnly ? <Pill text="Computer" /> : <Text style={{ color: C.muted, fontSize: 18 }}>›</Text>}
              </Pressable>
            ))}
          </Card>
        </View>
      ))}
      <Muted>New screens added to Hifi One appear here by themselves.</Muted>
      <Button title="Sign out" kind="ghost" onPress={onSignOut} />
    </ScrollView>
  );
}
