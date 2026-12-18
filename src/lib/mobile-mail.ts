// The Mail screens of the mobile app: the same company mailboxes as the website's /mail, read and written by members only
// (membership is the only way in, administrators included). Each list is the newest conversations of one mailbox, so the phone
// can keep them for reading offline; the phone shows message text only (incoming HTML stays on the website, shown sandboxed).
import type { PrismaClient } from "@prisma/client";
import { MailError } from "./mailer";
import { markThread, myMailboxes, sendFromMailbox, threadFor } from "./mailboxes";
import { oncePerClientRef } from "./mobile-outbox";
import { cleanMailText } from "./mail-html";

type Db = PrismaClient;
type Caller = { id: string; organizationId: string; name: string };

export const PHONE_THREADS = 50;
export const PHONE_FOLDERS = ["inbox", "sent", "archived"] as const;
export type PhoneFolder = (typeof PHONE_FOLDERS)[number];

export async function mailHome(db: Db, user: Caller, mailboxId?: string | null, folder: PhoneFolder = "inbox") {
  const boxes = await myMailboxes(db, user);
  if (boxes.length === 0) return { mailboxes: [], mailboxId: null, folder, threads: [] };
  const box = boxes.find((b) => b.id === mailboxId) ?? boxes[0];
  const unread = await db.mailThread.groupBy({ by: ["mailboxId"], where: { mailboxId: { in: boxes.map((b) => b.id) }, status: "OPEN", unread: { gt: 0 } }, _count: true });
  const unreadOf = new Map(unread.map((u) => [u.mailboxId, u._count]));
  const threads = await db.mailThread.findMany({
    where: {
      mailboxId: box.id,
      ...(folder === "archived" ? { status: "ARCHIVED" } : { status: "OPEN" }),
      ...(folder === "inbox" ? { messages: { some: { direction: "IN" } } } : folder === "sent" ? { messages: { some: { direction: "OUT" } } } : {}),
    },
    orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }],
    take: PHONE_THREADS,
  });
  return {
    mailboxes: boxes.map((b) => ({ id: b.id, address: b.address, name: b.displayName, canSend: !!b.members[0]?.canSend, unread: unreadOf.get(b.id) ?? 0 })),
    mailboxId: box.id,
    folder,
    threads: threads.map((t) => ({ id: t.id, subject: t.subject, counterpart: t.counterpart, snippet: cleanMailText(t.snippet ?? ""), unread: t.unread > 0, at: t.lastMessageAt.toISOString(), archived: t.status === "ARCHIVED" })),
  };
}

// One conversation with its messages, oldest first. Opening it marks it read, as on the website.
export async function mailConversation(db: Db, user: Caller, threadId: string) {
  const t = await threadFor(db, user, threadId);
  if (!t) return null;
  if (t.unread > 0) await db.mailThread.update({ where: { id: t.id }, data: { unread: 0 } });
  const messages = await db.mailMessage.findMany({ where: { threadId: t.id }, orderBy: { createdAt: "asc" } });
  const senders = new Map((await db.user.findMany({ where: { id: { in: [...new Set(messages.map((m) => m.sentById).filter(Boolean) as string[])] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const canSend = !!(await db.mailboxMember.findFirst({ where: { mailboxId: t.mailboxId, userId: user.id, canSend: true } }));
  return {
    id: t.id, subject: t.subject, counterpart: t.counterpart, mailboxId: t.mailboxId, mailbox: t.mailbox.address, archived: t.status === "ARCHIVED", canSend,
    messages: messages.map((m) => ({
      id: m.id, incoming: m.direction === "IN", from: m.fromName ? `${m.fromName} <${m.fromAddress}>` : m.fromAddress, to: m.toAddresses, cc: m.ccAddresses,
      text: m.direction === "IN" ? cleanMailText(m.text) : m.text, warning: m.direction === "IN" ? m.senderWarning : null, at: m.createdAt.toISOString(), attachments: m.attachmentNames, status: m.status, error: m.status === "FAILED" || m.status === "NOT_CONFIGURED" ? m.error : null,
      sentBy: m.sentById ? senders.get(m.sentById) ?? null : null,
    })),
  };
}

// A reply or a new email from the phone's Outbox. The clientRef makes a repeat send (after a dropped signal) answer the first result.
// Attachments stay on the website. Refusals (not a member, no subject, hourly limit) come back as MailError for the person to see.
export async function phoneSend(db: Db, user: Caller, p: { clientRef: string; mailboxId: string; to: string; cc?: string; subject: string; text: string; threadId?: string | null }) {
  const r = await oncePerClientRef(db, { userId: user.id, clientRef: p.clientRef, kind: "mail.send" },
    () => sendFromMailbox(db, { user, mailboxId: p.mailboxId, to: p.to, cc: p.cc, subject: p.subject, text: p.text, threadId: p.threadId ?? null }),
    (m) => m.id);
  if (r.repeat) {
    const m = r.resultId ? await db.mailMessage.findUnique({ where: { id: r.resultId } }) : null;
    return { id: m?.id ?? null, threadId: m?.threadId ?? null, status: m?.status ?? "SENT", repeat: true };
  }
  return { id: r.result.id, threadId: r.result.threadId, status: r.result.status, repeat: false };
}

export async function phoneMark(db: Db, user: Caller, threadId: string, op: string) {
  if (op !== "archive" && op !== "unarchive" && op !== "unread") throw new MailError("Unknown action.");
  return markThread(db, user, threadId, op);
}
