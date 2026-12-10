// The company mail server (Mailcow, on the same VPS). Hifi One creates, pauses and re-opens real mailboxes through its API so
// staff can also read mail in phone and desktop mail apps (IMAP). The API key is entered by a Super Admin in Settings >
// Integrations (MAILCOW); MAILCOW_API_URL points at the server (default the local Mailcow web port). Free of Next.js imports.
import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { getKey } from "./integration-keys";

export class MailServerError extends Error {}

// Mailcow "active": 1 = normal, 2 = no sign-in but mail still arrives (used when a person leaves), 0 = off.
export type ServerActive = 1 | 2 | 0;

export type MailServer = {
  addMailbox(p: { localPart: string; domain: string; name: string; password: string; quotaMb: number }): Promise<void>;
  setActive(address: string, active: ServerActive): Promise<void>;
  setPassword(address: string, password: string): Promise<void>;
  setName(address: string, name: string): Promise<void>;
  exists(address: string): Promise<boolean>;
};

export function mailServerUrl(env: Record<string, string | undefined> = process.env) {
  return (env.MAILCOW_API_URL?.trim() || "http://127.0.0.1:8080").replace(/\/+$/, "");
}

// What a phone or Outlook asks for. The host is the mail server's name in DNS (MX and certificate).
export function mailAppSettings(env: Record<string, string | undefined> = process.env) {
  const host = (env.MAIL_SERVER_HOST?.trim() || "mx.hifimarketing.co").toLowerCase();
  return { host, imapPort: 993, smtpPort: 465, smtpStartTlsPort: 587, webmail: `https://${host}/SOGo` };
}

type Fetch = typeof fetch;
type Reply = { type?: string; msg?: unknown }[] | { type?: string; msg?: unknown };

// Mailcow answers 200 with [{ type: "success" | "danger" | "error", msg }]. Anything else is a failure.
function check(body: Reply, what: string) {
  const list = Array.isArray(body) ? body : [body];
  const bad = list.find((r) => r && r.type !== "success");
  if (!list.length || bad) {
    const msg = bad ? (Array.isArray(bad.msg) ? bad.msg.join(" ") : String(bad.msg ?? "")) : "empty answer";
    throw new MailServerError(`The mail server refused to ${what}: ${msg}`.slice(0, 300));
  }
}

export function mailcowClient(apiKey: string, baseUrl = mailServerUrl(), f: Fetch = fetch): MailServer {
  const call = async (method: "GET" | "POST", path: string, body?: unknown): Promise<unknown> => {
    let res: Response;
    try {
      res = await f(`${baseUrl}/api/v1/${path}`, {
        method, headers: { "X-API-Key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15_000),
      });
    } catch (e) {
      throw new MailServerError(`The mail server did not answer (${(e as Error).message}).`);
    }
    if (res.status === 401 || res.status === 403) throw new MailServerError("The mail server refused the API key. Check it in Settings › Integrations.");
    if (!res.ok) throw new MailServerError(`The mail server answered ${res.status}.`);
    return res.json();
  };
  const edit = async (address: string, attr: Record<string, string>, what: string) => check((await call("POST", "edit/mailbox", { items: [address], attr })) as Reply, what);
  return {
    async addMailbox(p) {
      const body = {
        local_part: p.localPart, domain: p.domain, name: p.name, quota: String(p.quotaMb), password: p.password, password2: p.password,
        active: "1", force_pw_update: "0", tls_enforce_in: "1", tls_enforce_out: "1",
      };
      check((await call("POST", "add/mailbox", body)) as Reply, `create ${p.localPart}@${p.domain}`);
    },
    setActive: (address, active) => edit(address, { active: String(active) }, `change ${address}`),
    setPassword: (address, password) => edit(address, { password, password2: password }, `set the password of ${address}`),
    setName: (address, name) => edit(address, { name }, `rename ${address}`),
    async exists(address) {
      const r = (await call("GET", `get/mailbox/${encodeURIComponent(address)}`)) as { username?: string } | unknown[];
      return !Array.isArray(r) && Boolean(r && (r as { username?: string }).username);
    },
  };
}

let testServer: MailServer | null | undefined;
export function setMailServerForTests(s: MailServer | null | undefined) { testServer = s; }

// The connected mail server, or null when no API key is set ("not configured": nothing is pretended).
export async function mailServer(db: PrismaClient, organizationId: string): Promise<MailServer | null> {
  if (testServer !== undefined) return testServer;
  const key = await getKey(db, organizationId, "MAILCOW");
  return key ? mailcowClient(key) : null;
}

// A long random password nobody sees; the person sets their own from My Space › Mailbox › Use on your phone.
export const unusablePassword = () => `${crypto.randomBytes(24).toString("base64url")}aA1!`;
