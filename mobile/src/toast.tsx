import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Text } from "react-native";
import { C } from "./ui";

// A short "Saved" style message near the bottom of the screen for a few seconds, the same idea as the website's toasts.
// showToast() can be called from any screen; ToastHost (in App) draws the latest one above the tab bar.
type Toast = { id: number; message: string; kind: "ok" | "error" };
let listener: ((t: Toast) => void) | null = null;
let next = 1;

export function showToast(message: string, kind: "ok" | "error" = "ok") {
  listener?.({ id: next++, message, kind });
  AccessibilityInfo.announceForAccessibility(message);
}

export function ToastHost() {
  const [toast, setToast] = useState<Toast | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    listener = (t) => setToast(t);
    return () => { listener = null; };
  }, []);
  useEffect(() => {
    if (!toast) return;
    Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    const hide = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setToast((cur) => (cur?.id === toast.id ? null : cur)));
    }, toast.kind === "error" ? 6000 : 3000);
    return () => clearTimeout(hide);
  }, [toast, opacity]);
  if (!toast) return null;
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", left: 16, right: 16, bottom: 84, alignItems: "center", opacity }}>
      <Text style={{ backgroundColor: toast.kind === "error" ? C.danger : C.fg, color: "#fff", fontSize: 14, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, overflow: "hidden", maxWidth: 420 }}>
        {toast.kind === "error" ? "! " : "✓ "}{toast.message}
      </Text>
    </Animated.View>
  );
}
