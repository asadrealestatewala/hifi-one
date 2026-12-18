import { ActivityIndicator, Pressable, StyleSheet, Text, View, type TextStyle, type ViewStyle } from "react-native";
import type { ReactNode } from "react";

export const C = { bg: "#f6f7fb", fg: "#161a33", surface: "#ffffff", border: "#e5e7f0", muted: "#6b7189", primary: "#d4141b", navy: "#12163a", danger: "#9f1239", warning: "#8a5a00", hover: "#f0f1f8", success: "#1e7a46" };

export function Button({ title, onPress, busy, kind = "primary", disabled }: { title: string; onPress: () => void; busy?: boolean; kind?: "primary" | "ghost"; disabled?: boolean }) {
  const ghost = kind === "ghost";
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={busy || disabled} style={({ pressed }) => [s.btn, ghost && s.btnGhost, (pressed || busy || disabled) && { opacity: 0.6 }]}>
      {busy ? <ActivityIndicator color={ghost ? C.primary : "#fff"} /> : <Text style={[s.btnText, ghost && { color: C.primary }]}>{title}</Text>}
    </Pressable>
  );
}
export const Card = ({ children, style }: { children: ReactNode; style?: ViewStyle }) => <View style={[s.card, style]}>{children}</View>;
export const H = ({ children }: { children: ReactNode }) => <Text style={s.h}>{children}</Text>;
export const Muted = ({ children }: { children: ReactNode }) => <Text style={{ color: C.muted, fontSize: 13 }}>{children}</Text>;
export const ErrorText = ({ children }: { children?: string }) => (children ? <Text accessibilityRole="alert" style={{ color: C.danger, fontSize: 13 }}>{children}</Text> : null);
export const Empty = ({ title, hint }: { title: string; hint?: string }) => (
  <Card><Text style={{ fontWeight: "600", color: C.fg }}>{title}</Text>{hint ? <Muted>{hint}</Muted> : null}</Card>
);
export const Loading = () => <ActivityIndicator style={{ marginTop: 40 }} color={C.primary} />;

export function Failed({ error, reload }: { error: string; reload: () => void }) {
  return <View style={{ padding: 16, gap: 10 }}><ErrorText>{error}</ErrorText><Button title="Try again" onPress={reload} /></View>;
}
export function Back({ onPress, title }: { onPress: () => void; title: string }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={{ paddingVertical: 6 }}><Text style={{ color: C.primary, fontWeight: "600" }}>‹ {title}</Text></Pressable>;
}
export const OkText = ({ children }: { children?: string }) => (children ? <Text accessibilityRole="alert" style={{ color: C.success, fontSize: 13 }}>{children}</Text> : null);
// A row of choices (sub-sections of a screen, or filters). One is always picked.
export function Chips<K extends string>({ items, value, onChange }: { items: [K, string][]; value: K; onChange: (k: K) => void }) {
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {items.map(([k, label]) => (
        <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: value === k }} onPress={() => onChange(k)} style={{ paddingVertical: 7, paddingHorizontal: 14, borderRadius: 99, backgroundColor: value === k ? C.primary : C.hover }}>
          <Text style={{ color: value === k ? "#fff" : C.fg, fontWeight: "600" }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
// A small coloured label; the words always carry the meaning, the colour only helps.
export function Pill({ text, tone = "neutral" }: { text: string; tone?: "neutral" | "warning" | "danger" | "success" | "primary" }) {
  const bg = { neutral: C.hover, warning: "#fdf3e1", danger: "#fbe9e7", success: "#e6f5ec", primary: "#ecebfd" }[tone];
  const fg = { neutral: C.muted, warning: C.warning, danger: C.danger, success: "#1e7a46", primary: C.primary }[tone];
  return <Text style={{ backgroundColor: bg, color: fg, fontSize: 12, fontWeight: "600", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, overflow: "hidden", alignSelf: "flex-start" }}>{text}</Text>;
}
export const input: TextStyle = { borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 10, fontSize: 15, color: C.fg, backgroundColor: C.bg };

export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
export const fmtMinutes = (m: number) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });

const s = StyleSheet.create({
  btn: { backgroundColor: C.primary, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 18, alignItems: "center", minHeight: 46, justifyContent: "center" },
  btnGhost: { backgroundColor: "transparent", borderWidth: 1, borderColor: C.primary },
  btnText: { color: "#fff", fontWeight: "600", fontSize: 15 },
  card: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 14, gap: 8 },
  h: { fontSize: 20, fontWeight: "700", color: C.fg },
});
// Money with its currency, never added across currencies. Digits grouped by hand so it reads the same on every phone.
export const fmtMoney = (amount: string, currency: string) => {
  const [whole, frac] = Number(amount).toFixed(2).split(".");
  return `${currency} ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${frac === "00" ? "" : `.${frac}`}`;
};
