// Fetching what a received email points to, on the server's side: its attachments (kept by Resend, the receiving
// service) and, when the reader asks for them, its pictures from the sender's servers. Pictures load through here so the
// sender never sees the reader's address, and only public internet addresses are fetched (never this server's own network).
import { createHmac, timingSafeEqual } from "node:crypto";
import { lookup } from "node:dns/promises";
import net from "node:net";

export const ATTACHMENT_MAX_BYTES = 40 * 1024 * 1024; // Resend accepts emails up to 40 MB in total
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

export class RemoteError extends Error {}

// ---------- signed picture addresses ----------

// A picture address is signed together with the message it belongs to, so the picture route is not an open proxy.
export function signImage(secret: string, messageId: string, url: string): string {
  return createHmac("sha256", secret).update(`mail-image\n${messageId}\n${url}`).digest("base64url").slice(0, 32);
}
export function imageSignatureOk(secret: string, messageId: string, url: string, sig: string): boolean {
  const want = Buffer.from(signImage(secret, messageId, url));
  const got = Buffer.from(sig);
  return got.length === want.length && timingSafeEqual(got, want);
}

// ---------- public addresses only ----------

export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb") || v.startsWith("ff");
}

export type Resolver = (host: string) => Promise<string[]>;
const dnsResolver: Resolver = async (host) => (await lookup(host, { all: true })).map((r) => r.address);

async function checkPublicUrl(raw: string, resolve: Resolver): Promise<URL> {
  let u: URL;
  try { u = new URL(raw); } catch { throw new RemoteError("Not a web address."); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new RemoteError("Only web addresses can be loaded.");
  if (u.username || u.password) throw new RemoteError("Addresses with a sign-in are not loaded.");
  if (u.port && u.port !== "80" && u.port !== "443") throw new RemoteError("Only standard web ports are loaded.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addrs = net.isIP(host) ? [host] : await resolve(host).catch(() => [] as string[]);
  if (!addrs.length) throw new RemoteError("The picture's server could not be found.");
  if (addrs.some(isPrivateAddress)) throw new RemoteError("Pictures from private networks are not loaded.");
  return u;
}

async function readCapped(res: Response, max: number): Promise<Buffer> {
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > max) throw new RemoteError("The file is too large.");
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel(); throw new RemoteError("The file is too large."); }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

const IMAGE_TYPES = /^image\/(png|jpeg|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon)$/;

// One remote picture: public addresses only, at most 3 redirects (each checked), pictures only (not SVG), 5 MB at most.
export async function fetchRemoteImage(url: string, opts: { resolve?: Resolver; fetcher?: typeof fetch } = {}): Promise<{ bytes: Buffer; contentType: string }> {
  const resolve = opts.resolve ?? dnsResolver;
  const doFetch = opts.fetcher ?? fetch;
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    const u = await checkPublicUrl(current, resolve);
    const res = await doFetch(u.toString(), { redirect: "manual", signal: AbortSignal.timeout(8_000), headers: { "User-Agent": "Mozilla/5.0 (compatible; MailImageProxy/1.0)", Accept: "image/*" } });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      if (!next) throw new RemoteError("The picture moved without saying where.");
      current = new URL(next, u).toString();
      continue;
    }
    if (!res.ok) throw new RemoteError(`The picture's server answered ${res.status}.`);
    const contentType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!IMAGE_TYPES.test(contentType)) throw new RemoteError("That address is not a picture.");
    return { bytes: await readCapped(res, IMAGE_MAX_BYTES), contentType };
  }
  throw new RemoteError("The picture moved too many times.");
}

// ---------- attachments of a received email (Resend) ----------

export type ReceivedAttachment = { id: string; filename: string; size: number; contentType: string; contentId: string | null; downloadUrl: string };
export type AttachmentSource = {
  list: (emailId: string) => Promise<ReceivedAttachment[]>;
  download: (a: ReceivedAttachment) => Promise<Buffer>;
};

// The Resend email id of a received message ("in:<emailId>:<mailboxId>"), or null for anything else.
export const receivedEmailId = (providerId: string | null | undefined) => /^in:([^:]+):/.exec(providerId ?? "")?.[1] ?? null;

export function resendAttachments(apiKey: string, fetcher: typeof fetch = fetch): AttachmentSource {
  return {
    async list(emailId) {
      const res = await fetcher(`https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}/attachments?limit=100`, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(15_000) });
      if (res.status === 404) return [];
      if (!res.ok) throw new RemoteError(`The mail service answered ${res.status}.`);
      const body = (await res.json()) as { data?: { id: string; filename?: string | null; size?: number; content_type?: string | null; content_id?: string | null; download_url?: string }[] };
      return (body.data ?? []).filter((a) => a.download_url).map((a) => ({
        id: a.id, filename: a.filename || "attachment", size: Number(a.size ?? 0), contentType: (a.content_type || "application/octet-stream").toLowerCase(),
        contentId: a.content_id ? a.content_id.replace(/^<|>$/g, "") : null, downloadUrl: a.download_url!,
      }));
    },
    async download(a) {
      const u = new URL(a.downloadUrl);
      if (u.protocol !== "https:" || !/(^|\.)resend\.(app|com)$/.test(u.hostname)) throw new RemoteError("Unexpected download address from the mail service.");
      if (a.size > ATTACHMENT_MAX_BYTES) throw new RemoteError("The file is too large.");
      const res = await fetcher(u.toString(), { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new RemoteError(res.status === 403 || res.status === 404 ? "The mail service no longer has this file." : `The mail service answered ${res.status}.`);
      return readCapped(res, ATTACHMENT_MAX_BYTES);
    },
  };
}

// Which stored attachment name a Resend attachment is: by position among the downloadable (non-inline) ones, else by name.
export function pickAttachment(list: ReceivedAttachment[], names: string[], index: number): ReceivedAttachment | null {
  const name = names[index];
  if (name === undefined) return null;
  const sameName = list.filter((a) => a.filename === name);
  if (sameName.length === 1) return sameName[0];
  const nth = names.slice(0, index).filter((n) => n === name).length;
  return sameName[nth] ?? list[index] ?? null;
}

// The key that signs picture addresses (the session secret, which every deployment has).
export function imageSecret(env: Record<string, string | undefined> = process.env): string {
  const s = env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (32+ characters)");
  return s;
}

export const mailImageUrl = (secret: string, messageId: string, url: string) =>
  `/api/mail/messages/${encodeURIComponent(messageId)}/image?u=${encodeURIComponent(url)}&s=${signImage(secret, messageId, url)}`;
export const mailInlineUrl = (messageId: string, cid: string) => `/api/mail/messages/${encodeURIComponent(messageId)}/inline/${encodeURIComponent(cid)}`;
export const mailAttachmentUrl = (messageId: string, index: number) => `/api/mail/messages/${encodeURIComponent(messageId)}/attachments/${index}`;
