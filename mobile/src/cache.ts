// The phone's copy of what each screen last showed, so every phone screen can still be read without internet. It is kept per
// signed-in person and wiped on sign-out. Each screen's GET answer is saved when it arrives; without a signal the screen shows the
// saved copy with the time it was taken. Only the newest MAX_ENTRIES answers are kept.
import { File, Paths } from "expo-file-system";

type Entry = { at: string; data: unknown };
const MAX_ENTRIES = 300;
let owner: string | null = null;
let entries: Record<string, Entry> | null = null;

const file = () => new File(Paths.document, "screen-cache.json");

function load(): Record<string, Entry> {
  if (entries) return entries;
  try {
    const f = file();
    const saved = f.exists ? (JSON.parse(f.textSync()) as { owner: string | null; entries: Record<string, Entry> }) : null;
    entries = saved && saved.owner === owner ? saved.entries : {};
  } catch { entries = {}; }
  return entries;
}

function save() {
  try {
    const f = file();
    if (!f.exists) f.create();
    f.writeSync(JSON.stringify({ owner, entries: entries ?? {} }));
  } catch { /* the copy is a convenience; the screen still works online */ }
}

// Called once the app knows who is signed in. Another person's copy is never shown.
export function setCacheOwner(userId: string) {
  if (owner === userId && entries) return;
  owner = userId;
  entries = null;
  load();
}

export function cached<T>(path: string): { at: string; data: T } | null {
  if (!owner) return null;
  const e = load()[path];
  return e ? { at: e.at, data: e.data as T } : null;
}

export function remember(path: string, data: unknown) {
  if (!owner) return;
  const all = load();
  all[path] = { at: new Date().toISOString(), data };
  const keys = Object.keys(all);
  if (keys.length > MAX_ENTRIES) {
    keys.sort((a, b) => all[a].at.localeCompare(all[b].at)).slice(0, keys.length - MAX_ENTRIES).forEach((k) => delete all[k]);
  }
  save();
}

export function clearCache() {
  owner = null;
  entries = {};
  try { const f = file(); if (f.exists) f.delete(); } catch { /* nothing to clear */ }
}

// The last signed-in person's copy of "me", so the app opens without internet instead of asking to sign in again.
export function lastOwner(): string | null {
  try {
    const f = file();
    return f.exists ? ((JSON.parse(f.textSync()) as { owner: string | null }).owner ?? null) : null;
  } catch { return null; }
}
