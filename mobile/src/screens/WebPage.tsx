import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Linking, Pressable, Text, View } from "react-native";
import { WebView, type WebViewNavigation } from "react-native-webview";
import type { AndroidWebViewProps, ShouldStartLoadRequest } from "react-native-webview/lib/WebViewTypes";
import { ApiError } from "../api";
import { Button, C, Muted } from "../ui";
import { APP_HOST, computerOnlyWhy, fileAddress, looksLikeFile, markWebSignedIn, userAgentMark, webAddress } from "../web";

// The package's combined iPhone + Android + Windows prop type collapses to "never" under this TypeScript; the app is Android.
const AndroidWebView = WebView as unknown as React.ComponentType<AndroidWebViewProps & { ref?: React.Ref<WebView> }>;

// Marks the page as shown inside the app before it draws, so the website hides its own phone tab bar (the app has one).
const MARK = "document.documentElement.setAttribute('data-in-app','1');true;";

// One website page inside the app, signed in as the same person. Links to other sites and files open in the phone's browser;
// computer-only pages show "Open on a computer"; without internet it says so and offers to try again.
export default function WebPage({ path, title, onBack }: { path: string; title?: string; onBack?: () => void }) {
  const view = useRef<WebView>(null);
  const [uri, setUri] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState<string | null>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [heading, setHeading] = useState(title ?? "");
  const wanted = useRef(path);
  const relogins = useRef(0);

  const open = useCallback(async (p: string, fresh = false) => {
    wanted.current = p;
    // Signing the page in again twice in a row without reaching a page means it will not work now: say so instead of looping
    if (fresh && ++relogins.current > 2) { relogins.current = 0; setUri(null); setError("This page could not be signed in. Sign out of the app and in again."); return; }
    setError("");
    const why = computerOnlyWhy(p);
    if (why) { setBlocked(why); return; }
    setBlocked(null);
    try { setUri(await webAddress(p, fresh)); }
    catch (e) {
      if (e instanceof ApiError && e.code === "computer_only") setBlocked(e.message.replace(/ opens on a computer only\.$/, ""));
      else setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  }, []);

  useEffect(() => { open(path); }, [open, path]);

  // Android's back button walks back through the pages first, then leaves the page.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (canGoBack) { view.current?.goBack(); return true; }
      if (onBack) { onBack(); return true; }
      return false;
    });
    return () => sub.remove();
  }, [canGoBack, onBack]);

  const onRequest = (req: ShouldStartLoadRequest) => {
    if (req.isTopFrame === false) return true;
    let url: URL;
    try { url = new URL(req.url); } catch { return false; }
    if (url.protocol === "tel:" || url.protocol === "mailto:" || url.protocol === "whatsapp:" || url.host !== APP_HOST) {
      Linking.openURL(req.url).catch(() => {});
      return false;
    }
    const p = url.pathname + url.search;
    if (url.pathname === "/api/app/web-login") return true;
    const why = computerOnlyWhy(url.pathname);
    if (why) { setBlocked(why); return false; }
    // The website asked to sign in: the website cookie ended, so sign the in-app browser in again for the page wanted
    if (url.pathname === "/login") { markWebSignedIn(false); open(url.searchParams.get("next") ?? wanted.current, true); return false; }
    if (looksLikeFile(p)) { fileAddress(p).then((a) => Linking.openURL(a)).catch(() => setError("The file could not be opened. Try again.")); return false; }
    wanted.current = p;
    return true;
  };

  const onNav = (n: WebViewNavigation) => {
    setCanGoBack(n.canGoBack);
    if (n.title && !n.loading) setHeading(n.title.replace(/\s*[|·-]\s*Hifi One\s*$/i, ""));
    if (n.loading) return;
    let url: URL;
    try { url = new URL(n.url); } catch { return; }
    if (url.host !== APP_HOST || url.pathname === "/api/app/web-login") return;
    // In-page moves (the website's own links) reach here without a load request: the sign-in page means the cookie ended
    if (url.pathname === "/login") { markWebSignedIn(false); open(url.searchParams.get("next") ?? wanted.current, true); return; }
    markWebSignedIn(true);
    relogins.current = 0;
    wanted.current = url.pathname + url.search;
  };

  const bar = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderColor: C.border, backgroundColor: C.surface }}>
      {(onBack || canGoBack) && (
        <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} onPress={() => (canGoBack && !blocked ? view.current?.goBack() : onBack?.())}>
          <Text style={{ color: C.primary, fontWeight: "700", fontSize: 16 }}>‹ Back</Text>
        </Pressable>
      )}
      <Text numberOfLines={1} style={{ flex: 1, fontWeight: "700", color: C.navy }}>{heading}</Text>
      {!blocked && <Pressable accessibilityRole="button" accessibilityLabel="Reload" hitSlop={10} onPress={() => (uri ? view.current?.reload() : open(wanted.current))}><Text style={{ color: C.primary, fontWeight: "600" }}>Reload</Text></Pressable>}
    </View>
  );

  if (blocked) {
    return (
      <View style={{ flex: 1 }}>
        {bar}
        <View style={{ padding: 24, gap: 8 }}>
          <Text style={{ fontWeight: "700", fontSize: 17, color: C.navy }}>Open on a computer</Text>
          <Muted>{`${blocked} is kept off phones to protect private details. Open Hifi One on a computer to use it.`}</Muted>
          {canGoBack && <Button title="Go back" kind="ghost" onPress={() => setBlocked(null)} />}
        </View>
      </View>
    );
  }
  if (error) {
    return <View style={{ flex: 1 }}>{bar}<View style={{ padding: 24, gap: 12 }}><Muted>{error}</Muted><Button title="Try again" onPress={() => open(wanted.current)} /></View></View>;
  }
  if (!uri) return <View style={{ flex: 1 }}>{bar}<ActivityIndicator style={{ marginTop: 40 }} color={C.primary} /></View>;

  return (
    <View style={{ flex: 1 }}>
      {bar}
      <AndroidWebView
        ref={view}
        source={{ uri }}
        applicationNameForUserAgent={userAgentMark()}
        injectedJavaScriptBeforeContentLoaded={MARK}
        onShouldStartLoadWithRequest={onRequest}
        onNavigationStateChange={onNav}
        setSupportMultipleWindows={false}
        startInLoadingState
        renderLoading={() => <ActivityIndicator style={{ position: "absolute", top: 40, alignSelf: "center" }} color={C.primary} />}
        renderError={() => (
          <View style={{ position: "absolute", inset: 0, backgroundColor: C.bg, padding: 24, gap: 12 }}>
            <Text style={{ fontWeight: "700", color: C.navy }}>No internet</Text>
            <Muted>This page needs the internet. The app's own screens (Home, Tasks, Field visits) keep working offline.</Muted>
            <Button title="Try again" onPress={() => view.current?.reload()} />
          </View>
        )}
        style={{ flex: 1, backgroundColor: C.bg }}
      />
    </View>
  );
}
