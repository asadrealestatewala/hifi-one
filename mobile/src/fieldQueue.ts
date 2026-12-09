// Field visits are saved on the phone first and sent when there is a signal, oldest first, one at a time. Each visit carries its own
// id (clientRef), so a visit sent twice after a dropped connection is saved once on the server. Photos are copied into the app's own
// folder so the system cannot clear them before they are sent. A refused visit (4xx) stays with the server's reason for the agent.
import { Directory, File, Paths } from "expo-file-system";
import { apiForm } from "./api";

export type QueuedPhoto = { uri: string; category: "VISITING_CARD" | "PREMISES" };
export type QueuedVisit = { id: string; savedAt: string; business: string; fields: Record<string, string>; photos: QueuedPhoto[]; refused?: string };

const store = () => new File(Paths.document, "field-queue.json");
const photoDir = () => new Directory(Paths.document, "field-photos");

export function readQueue(): QueuedVisit[] {
  try { const f = store(); return f.exists ? (JSON.parse(f.textSync()) as QueuedVisit[]) : []; } catch { return []; }
}
function writeQueue(q: QueuedVisit[]) {
  const f = store();
  if (!f.exists) f.create();
  f.writeSync(JSON.stringify(q));
}

export const newRef = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// Keep a copy of each photo in the app's folder, then queue the visit.
export function queueVisit(v: Omit<QueuedVisit, "photos"> & { photos: QueuedPhoto[] }) {
  const dir = photoDir();
  if (!dir.exists) dir.create({ intermediates: true });
  const photos = v.photos.map((p, i) => {
    try { const to = new File(dir, `${v.id}-${i}.jpg`); new File(p.uri).copySync(to); return { ...p, uri: to.uri }; }
    catch { return p; }
  });
  writeQueue([...readQueue(), { ...v, photos }]);
}

function forget(v: QueuedVisit) {
  for (const p of v.photos) { try { const f = new File(p.uri); if (f.exists) f.delete(); } catch { /* already gone */ } }
}

export function removeVisit(id: string) {
  const q = readQueue();
  const v = q.find((x) => x.id === id);
  if (v) forget(v);
  writeQueue(q.filter((x) => x.id !== id));
}

// Send a refused visit once more (for example after the manager fixed the agent's profile).
export function retryVisit(id: string) {
  writeQueue(readQueue().map((x) => (x.id === id ? { ...x, refused: undefined } : x)));
}

export type SyncResult = { sent: number; refused: number; waiting: number; offline: boolean; lastMessage?: string };

let running: Promise<SyncResult> | null = null;
export function syncQueue(): Promise<SyncResult> {
  if (!running) running = run().finally(() => { running = null; });
  return running;
}

async function run(): Promise<SyncResult> {
  let sent = 0, offline = false, lastMessage: string | undefined;
  for (const v of readQueue()) {
    if (v.refused) continue;
    const form = new FormData();
    form.append("clientRef", v.id);
    for (const [k, val] of Object.entries(v.fields)) if (val) form.append(k, val);
    v.photos.forEach((p, i) => {
      form.append("photo", { uri: p.uri, name: `${v.id}-${i}.jpg`, type: "image/jpeg" } as unknown as Blob);
      form.append("photoCategory", p.category);
    });
    let status = 0, error = "";
    try { const r = await apiForm<{ ok?: boolean }>("field/visits", form); status = r.status; error = r.data.error ?? ""; }
    catch { offline = true; break; }
    if (status >= 200 && status < 300) { forget(v); writeQueue(readQueue().filter((x) => x.id !== v.id)); sent++; continue; }
    if (status === 401 || status >= 500 || status === 429 || status === 408) { offline = status !== 401; lastMessage = error || undefined; break; }
    writeQueue(readQueue().map((x) => (x.id === v.id ? { ...x, refused: error || `Refused (${status}).` } : x)));
    lastMessage = error;
  }
  const q = readQueue();
  return { sent, refused: q.filter((x) => x.refused).length, waiting: q.filter((x) => !x.refused).length, offline, lastMessage };
}
