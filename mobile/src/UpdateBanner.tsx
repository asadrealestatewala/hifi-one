import * as Application from "expo-application";
import * as Updates from "expo-updates";
import { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { API_URL } from "./api";
import { C } from "./ui";

// "1.2.10" > "1.2.9"
export function newer(a: string, b: string): boolean {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d > 0;
  }
  return false;
}

// Two kinds of news about the app itself, shown above every screen:
//  1. new screens were downloaded in the background (automatic update): one tap restarts into them;
//  2. the website offers a newer app file than the one installed (a change automatic updates cannot carry): one tap downloads it.
export default function UpdateBanner({ offered }: { offered: { version: string; url: string } | null | undefined }) {
  const { isUpdatePending } = Updates.useUpdates();
  const [later, setLater] = useState<string | null>(null);
  const installed = Application.nativeApplicationVersion;
  const reinstall = offered && installed && newer(offered.version, installed) ? offered : null;

  if (reinstall && later !== "install") {
    return (
      <Bar text={`Version ${reinstall.version} of the app is available. Install it once to keep getting new screens.`} action="Install" onAction={() => Linking.openURL(`${API_URL}${reinstall.url}`)} onLater={() => setLater("install")} />
    );
  }
  if (isUpdatePending && later !== "restart") {
    return <Bar text="New screens are ready." action="Restart now" onAction={() => { Updates.reloadAsync().catch(() => {}); }} onLater={() => setLater("restart")} />;
  }
  return null;
}

function Bar({ text, action, onAction, onLater }: { text: string; action: string; onAction: () => void; onLater: () => void }) {
  return (
    <View accessibilityRole="alert" style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: C.navy }}>
      <Text style={{ flex: 1, color: "#fff", fontSize: 13 }}>{text}</Text>
      <Pressable accessibilityRole="button" onPress={onLater} hitSlop={8}><Text style={{ color: "#fff", opacity: 0.75, fontSize: 13 }}>Later</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8} style={{ backgroundColor: "#fff", borderRadius: 99, paddingHorizontal: 12, paddingVertical: 6 }}>
        <Text style={{ color: C.navy, fontWeight: "700", fontSize: 13 }}>{action}</Text>
      </Pressable>
    </View>
  );
}
