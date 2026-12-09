// The Outbox: what a person does without internet waits here and is sent, oldest first, when the signal returns. Each action carries
// its own id (clientRef), so the server does it once even if the phone sends it twice after a dropped connection. An action the server
// refuses (no access, something changed meanwhile) stays with the server's reason in "Needs your attention" until the person retries
// or removes it. Field visits keep their own queue with photos (fieldQueue.ts); syncAll() sends both and reports one total.
import { File, Paths } from "expo-file-system";
import { ApiError, api } from "./api";
import { newRef, readQueue, removeVisit, retryVisit, syncQueue, type QueuedVisit } from "./fieldQueue";

export type OutboxItem = { id: string; kind: string; label: string; path: string; body: Record<string, unknown>; savedAt: string; refused?: string };
export const KEEP_DAYS = 30;

const store = () => new File(Paths.document, "outbox.json");
export function readOutbox(): OutboxItem[] {
  try { const f = store(); return f.exists ? (JSON.parse(f.textSync()) as OutboxItem[]) : []; } catch { return []; }
}
function writeOutbox(q: OutboxItem[]) {
  const f = store();
  if (!f.exists) f.create();
  f.writeSync(JSON.stringify(q));
}

const listeners = new Set<() => void>();
export function onOutboxChange(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
const changed = () => listeners.forEach((f) => f());

export function enqueue(kind: string, label: string, path: string, body: Record<string, unknown>): OutboxItem {
  const item: OutboxItem = { id: newRef(), kind, label, path, body, savedAt: new Date().toISOString() };
  writeOutbox([...readOutbox(), item]);
  changed();
  void syncAll();
  return item;
}

export function removeItem(id: string) {
  writeOutbox(readOutbox().filter((x) => x.id !== id));
  if (readQueue().some((v) => v.id === id)) removeVisit(id);
  changed();
}

// Try a refused action once more (after the person fixed what was wrong elsewhere, for example asked for access).
export function retryItem(id: string) {
  writeOutbox(readOutbox().map((x) => (x.id === id ? { ...x, refused: undefined } : x)));
  retryVisit(id);
  changed();
  void syncAll();
}

export type Attention = { id: string; label: string; reason: string; savedAt: string; kind: "action" | "visit" };
export type SyncState = { waiting: number; attention: Attention[]; offline: boolean; sending: boolean };

let sending = false;
let lastOffline = false;
export function syncState(): SyncState {
  const out = readOutbox();
  const visits = readQueue();
  return {
    waiting: out.filter((x) => !x.refused).length + visits.filter((v) => !v.refused).length,
    attention: [
      ...out.filter((x) => x.refused).map((x) => ({ id: x.id, label: x.label, reason: x.refused!, savedAt: x.savedAt, kind: "action" as const })),
      ...visits.filter((v: QueuedVisit) => v.refused).map((v) => ({ id: v.id, label: `Visit: ${v.business}`, reason: v.refused!, savedAt: v.savedAt, kind: "visit" as const })),
    ],
    offline: lastOffline,
    sending,
  };
}

let running: Promise<SyncState> | null = null;
export function syncAll(): Promise<SyncState> {
  if (!running) running = run().finally(() => { running = null; sending = false; changed(); });
  return running;
}

async function run(): Promise<SyncState> {
  sending = true;
  changed();
  let offline = false;
  const tooOld = Date.now() - KEEP_DAYS * 86_400_000;
  for (const item of readOutbox()) {
    if (item.refused) continue;
    if (new Date(item.savedAt).getTime() < tooOld) { mark(item.id, `Not sent within ${KEEP_DAYS} days.`); continue; }
    try {
      await api(item.path, { method: "POST", body: { ...item.body, clientRef: item.id } });
      writeOutbox(readOutbox().filter((x) => x.id !== item.id));
      changed();
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      // No signal, server busy or signed out: stop and try again later, in the same order
      if (status === 0 || status === 401 || status === 408 || status === 429 || status >= 500) { offline = status !== 401; break; }
      mark(item.id, e instanceof Error ? e.message : `Refused (${status}).`);
    }
  }
  if (!offline) { const r = await syncQueue(); offline = r.offline; }
  lastOffline = offline;
  return syncState();
}

function mark(id: string, reason: string) {
  writeOutbox(readOutbox().map((x) => (x.id === id ? { ...x, refused: reason } : x)));
  changed();
}

// Field visits saved in the visit queue change the total too.
export const outboxChanged = changed;

// On sign-out the Outbox is kept only if empty; the app asks first when something is still waiting (see App.tsx).
export function clearOutbox() {
  writeOutbox([]);
  for (const v of readQueue()) removeVisit(v.id);
  changed();
}
