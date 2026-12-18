import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { ApiError, api, clearToken, loadToken, setSignedOutHandler, type Me } from "./api";
import { cached, clearCache, lastOwner, remember, setCacheOwner } from "./cache";
import { clearOutbox } from "./outbox";
import { AttentionScreen, SyncBar, useSync } from "./SyncBar";
import Mail from "./screens/Mail";
import { ClientApprovalsScreen, ClientHomeScreen, ClientProjectsScreen, ClientRequestsScreen } from "./screens/Client";
import Approvals from "./screens/Approvals";
import Home, { type HomeTarget } from "./screens/Home";
import Inbox from "./screens/Inbox";
import Login from "./screens/Login";
import MeScreen from "./screens/Me";
import Tasks from "./screens/Tasks";
import Work from "./screens/Work";
import SupportGate from "./screens/Support";
import { onNotificationTap, registerForPush, unregisterPush } from "./push";
import { C, Loading } from "./ui";
import { SECTION_INFO, sortSections } from "./sections";
import type { Section } from "./api";
import UpdateBanner from "./UpdateBanner";
import { ToastHost } from "./toast";
import Menu from "./screens/Menu";
import WebPage from "./screens/WebPage";
import { markWebSignedIn, setComputerOnly, type AppMenu } from "./web";

type Tab = "home" | "tasks" | "work" | "approvals" | "me" | "inbox" | "projects" | "requests" | "menu" | "mail" | "attention";

// Android draws apps under the status bar and the gesture bar, so every screen sits inside a safe-area view
// (react-native's own SafeAreaView only pads on iPhone, which is why the clock covered the header before 0.4.0).
export default function App() {
  return <SafeAreaProvider><Root /></SafeAreaProvider>;
}

function Root() {
  const [state, setState] = useState<"boot" | "out" | "in">("boot");
  const [me, setMe] = useState<Me["user"] | null>(null);
  const [tab, setTab] = useState<Tab>("home");
  const [meStart, setMeStart] = useState<"time" | undefined>(undefined);
  const [section, setSection] = useState<Section>("sales");
  const [unread, setUnread] = useState(0);
  const [waiting, setWaiting] = useState(0);
  const [offered, setOffered] = useState<NonNullable<Me["app"]>["android"]>(null);
  // The website menu (every screen the person may open as a website page) and a page another screen asked to open
  const [menu, setMenu] = useState<AppMenu | null>(null);
  const [openPage, setOpenPage] = useState<string | null>(null);
  const [mail, setMail] = useState<{ mailboxes: number; unread: number }>({ mailboxes: 0, unread: 0 });
  const sync = useSync();

  const heard = useCallback((m: Me) => { setMe(m.user); if (m.app) setOffered(m.app.android); setUnread(m.notifications?.unread ?? 0); setWaiting(m.approvals?.waiting ?? 0); if (m.mail) setMail(m.mail); }, []);
  const enter = useCallback(async () => {
    try {
      const m = await api<Me>("me");
      setCacheOwner(m.user.id); remember("me", m);
      heard(m); setState("in"); registerForPush();
      api<AppMenu>("menu").then((x) => { setComputerOnly(x.computerOnly); setMenu(x); remember("menu", x); }).catch(() => {});
    }
    catch (e) {
      // No signal: open with the last signed-in person's saved copy instead of asking to sign in again
      const owner = e instanceof ApiError && e.status === 0 ? lastOwner() : null;
      if (owner) setCacheOwner(owner);
      const copy = owner ? cached<Me>("me") : null;
      const savedMenu = owner ? cached<AppMenu>("menu") : null;
      if (copy) { heard(copy.data); if (savedMenu) { setComputerOnly(savedMenu.data.computerOnly); setMenu(savedMenu.data); } setState("in"); }
      else setState("out");
    }
  }, [heard]);

  useEffect(() => {
    setSignedOutHandler(() => setState("out"));
    loadToken().then((t) => (t ? enter() : setState("out")));
  }, [enter]);

  useEffect(() => onNotificationTap(() => setTab("inbox")), []);

  const doSignOut = async () => { await unregisterPush(); await api("logout", { method: "POST" }).catch(() => {}); await clearToken(); clearOutbox(); clearCache(); markWebSignedIn(false); setMenu(null); setState("out"); setTab("home"); };
  // Nothing done offline is lost by surprise: signing out with unsent work asks first
  const signOut = () => {
    const left = sync.waiting + sync.attention.length;
    if (!left) return void doSignOut();
    Alert.alert("Not sent yet", `${left} thing${left === 1 ? " you did has" : "s you did have"} not reached Hifi One yet. Signing out removes ${left === 1 ? "it" : "them"} from this phone.`, [
      { text: "Stay signed in", style: "cancel" },
      { text: "Sign out anyway", style: "destructive", onPress: () => void doSignOut() },
    ]);
  };
  // A notice with a link (or any screen) opens that website page in the Menu tab
  const openWeb = useCallback((path: string) => { setOpenPage(path); setTab("menu"); }, []);
  const pageOpened = useCallback(() => setOpenPage(null), []);

  if (state === "boot") return <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}><Loading /></SafeAreaView>;
  if (state === "out") return <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1, backgroundColor: C.navy }}><StatusBar style="light" /><Login onDone={enter} /></SafeAreaView>;

  // Everyone shares sign-in, the inbox and the Menu; the server decides which screens each may use.
  // Partners and vendors use their portal as website pages: Home is their portal's home page.
  const client = me?.kind === "client";
  const portal = me?.kind === "partner" || me?.kind === "vendor";
  const sections = sortSections(me?.sections ?? []);
  const showApprovals = !!me?.can.approvals || waiting > 0;
  const tabs: [Tab, string, number?][] = portal
    ? [["home", "Home"], ["inbox", "Updates", unread], ["menu", "Menu"]]
    : client
    ? [["home", "Home"], ["projects", "Projects"], ["approvals", "Approvals"], ["requests", "Requests"], ["inbox", "Inbox"], ["menu", "Menu"]]
    : [
      ["home", "Home"],
      ...(me?.can.tasks ? [["tasks", "Tasks"] as [Tab, string]] : []),
      ...(sections.length ? [["work", sections.length === 1 ? SECTION_INFO[sections[0]].label : "Work"] as [Tab, string]] : []),
      ...(showApprovals ? [["approvals", "Approvals", waiting] as [Tab, string, number]] : []),
      ["me", "Me"],
      ["menu", "Menu"],
    ];
  const goHome = (t: HomeTarget) => {
    if (t === "time") { setMeStart("time"); setTab("me"); }
    else if (t === "tasks" || t === "approvals") setTab(t);
    else { setSection(t); setTab("work"); }
  };
  const open = (t: Tab) => { if (t === "me") setMeStart(undefined); setTab(t); };

  return (
    <SafeAreaView edges={["top", "left", "right", "bottom"]} style={{ flex: 1, backgroundColor: C.surface }}>
      <StatusBar style="dark" />
      <UpdateBanner offered={offered} />
      <SyncBar sync={sync} onOpen={() => setTab("attention")} />
      {!client && !portal && <SupportGate />}
      {!client && !portal && (
        // Inbox lives behind the bell on every staff screen, so it does not take a tab
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderColor: C.border, backgroundColor: C.surface }}>
          <Text style={{ fontWeight: "800", fontSize: 17, color: C.navy, flex: 1 }}>Hifi One</Text>
          {mail.mailboxes > 0 && (
            <Pressable accessibilityRole="button" accessibilityLabel={mail.unread ? `Mail, ${mail.unread} unread` : "Mail"} onPress={() => setTab("mail")} hitSlop={10} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99, backgroundColor: tab === "mail" ? C.hover : "transparent" }}>
              <Text style={{ fontSize: 18 }}>✉️</Text>
              {mail.unread > 0 && <Text style={{ backgroundColor: C.primary, color: "#fff", fontSize: 12, fontWeight: "700", paddingHorizontal: 6, borderRadius: 99, overflow: "hidden" }}>{mail.unread > 99 ? "99+" : mail.unread}</Text>}
            </Pressable>
          )}
          <Pressable accessibilityRole="button" accessibilityLabel={unread ? `Inbox, ${unread} unread` : "Inbox"} onPress={() => setTab("inbox")} hitSlop={10} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99, backgroundColor: tab === "inbox" ? C.hover : "transparent" }}>
            <Text style={{ fontSize: 18 }}>🔔</Text>
            {unread > 0 && <Text style={{ backgroundColor: C.danger, color: "#fff", fontSize: 12, fontWeight: "700", paddingHorizontal: 6, borderRadius: 99, overflow: "hidden" }}>{unread > 99 ? "99+" : unread}</Text>}
          </Pressable>
        </View>
      )}
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        {tab === "home" && (portal
          ? (menu ? <WebPage path={menu.home} title={me?.kind === "partner" ? "Hifi Partner Stack" : "Vendor portal"} /> : <Loading />)
          : client ? <ClientHomeScreen go={(t) => setTab(t)} onSignOut={signOut} /> : <Home go={goHome} onLoaded={heard} />)}
        {tab === "projects" && <ClientProjectsScreen />}
        {tab === "approvals" && (client ? <ClientApprovalsScreen /> : <Approvals onChange={setWaiting} />)}
        {tab === "requests" && <ClientRequestsScreen />}
        {tab === "tasks" && <Tasks canEdit={!!me?.can.editTasks} />}
        {tab === "work" && me && sections.length > 0 && <Work me={me} sections={sections} section={section} onSection={setSection} openApprovals={() => setTab("approvals")} />}
        {tab === "me" && me && <MeScreen me={me} onSignOut={signOut} start={meStart} />}
        {tab === "inbox" && <Inbox onUnread={setUnread} onOpen={openWeb} />}
        {tab === "mail" && <Mail onBack={() => setTab("home")} />}
        {tab === "attention" && <AttentionScreen sync={sync} onBack={() => setTab("home")} />}
        {tab === "menu" && <Menu open={openPage} onOpened={pageOpened} onSignOut={signOut} onMenu={setMenu} />}
      </View>
      <View accessibilityRole="tablist" style={{ flexDirection: "row", borderTopWidth: 1, borderColor: C.border, backgroundColor: C.surface }}>
        {tabs.map(([k, label, badge]) => (
          <Pressable key={k} accessibilityRole="tab" accessibilityLabel={badge ? `${label}, ${badge} waiting` : label} accessibilityState={{ selected: tab === k }} onPress={() => open(k)} style={{ flex: 1, alignItems: "center", paddingVertical: 14 }}>
            <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: tab === k ? "700" : "500", color: tab === k ? C.primary : C.muted }}>{label}{badge ? ` (${badge})` : ""}</Text>
          </Pressable>
        ))}
      </View>
      <ToastHost />
    </SafeAreaView>
  );
}
