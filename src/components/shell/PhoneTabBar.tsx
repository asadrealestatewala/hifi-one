"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import Icon from "./Icon";
import { activeTab, type WebSection, type WebTab } from "@/lib/mobile-web-nav";

// The phone tab bar: the same tabs as the Hifi One Android app, at the bottom of phone-width screens (in the browser and in the
// iPhone home-screen app). Computers keep the sidebar only. "Work" opens a sheet with the team sections the role allows.
// Inside the Android app (which has its own tab bar) the app marks the page and globals.css hides this bar (data-phone-tabbar).
// The tabs and sections were chosen on the server from the person's permissions; each page checks its own permission again.
export default function PhoneTabBar({ tabs, sections = [], counts = {}, label }: { tabs: WebTab[]; sections?: WebSection[]; counts?: Record<string, number>; label: string }) {
  const path = usePathname();
  const [workOpen, setWorkOpen] = useState(false);
  useEffect(() => { setWorkOpen(false); }, [path]);
  useEffect(() => {
    if (!workOpen) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setWorkOpen(false); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [workOpen]);
  const on = activeTab(tabs, path);
  const item = "relative flex min-w-0 flex-1 flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] font-medium";

  return (
    <>
      {/* Keeps the end of every page clear of the bar */}
      <div aria-hidden data-phone-tabbar className="h-[calc(64px+env(safe-area-inset-bottom))] md:hidden print:hidden" />
      {workOpen && (
        <>
          <div className="fixed inset-0 z-[45] bg-black/40 md:hidden" onClick={() => setWorkOpen(false)} aria-hidden="true" />
          <div role="dialog" aria-label="Work" className="fixed inset-x-0 bottom-0 z-[46] rounded-t-2xl border-t border-border bg-surface px-4 pt-3 shadow-2xl md:hidden" style={{ paddingBottom: "calc(76px + env(safe-area-inset-bottom))" }}>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Work</h2>
              <button type="button" onClick={() => setWorkOpen(false)} className="rounded-md p-1.5 text-muted hover:bg-hover" aria-label="Close"><Icon name="close" className="h-4 w-4" /></button>
            </div>
            <ul className="grid grid-cols-2 gap-2">
              {sections.map((s) => (
                <li key={s.key}>
                  <Link href={s.href} className="flex items-center gap-2.5 rounded-xl border border-border px-3 py-3 text-sm font-medium hover:bg-hover">
                    <Icon name={s.icon} className="h-4 w-4 text-primary" />{s.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
      <nav aria-label={label} data-phone-tabbar className="fixed inset-x-0 bottom-0 z-50 flex border-t border-border bg-surface/95 backdrop-blur md:hidden print:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)", paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}>
        {tabs.map((t) => {
          const active = t.key === "work" && workOpen ? true : on === t.key && !workOpen;
          const cls = `${item} ${active ? "text-primary" : "text-muted"}`;
          const count = counts[t.key] ?? 0;
          const inner = (
            <>
              <Icon name={t.icon} className="h-5 w-5" />
              <span className="max-w-full truncate px-1">{t.label}</span>
              {count > 0 && <span className="absolute left-1/2 top-1 ml-2 rounded-full bg-brand px-1.5 text-[10px] font-semibold leading-4 text-white" aria-label={`${count} waiting`}>{count > 99 ? "99+" : count}</span>}
            </>
          );
          return t.href === "#work"
            ? <button key={t.key} type="button" onClick={() => setWorkOpen((v) => !v)} aria-expanded={workOpen} className={cls}>{inner}</button>
            : <Link key={t.key} href={t.href} aria-current={active ? "page" : undefined} className={cls}>{inner}</Link>;
        })}
      </nav>
    </>
  );
}
