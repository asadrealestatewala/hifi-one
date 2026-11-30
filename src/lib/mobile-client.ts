// The client area of the mobile app. A thin layer over the same services the web client portal uses (src/lib/portal.ts,
// deliverables.ts, content.ts, support.ts), shaped as plain JSON for the phone. The client id always comes from the signed-in
// person's own record; nothing here trusts an id from the request without checking it belongs to that client.
// Only what the portal already shows is returned: client-visible tasks, issued invoices, shared comments and messages.
import type { PrismaClient } from "@prisma/client";
import { ContentError, bulkTransition, clientContent, transition } from "./content";
import { DeliverableError, decide, portalDeliverables } from "./deliverables";
import { clientCommented } from "./events";
import { formatMoney } from "./money";
import { unreadCount } from "./notifications";
import { portalAddComment, portalInvoices, portalManager, portalProject, portalProjects } from "./portal";
import { SupportError, clientReply, createRequest, portalRequest, portalRequests } from "./support";
import { LedgerError } from "./ledger-math";

type Db = PrismaClient;
export type ClientCaller = { id: string; organizationId: string; clientId: string };

export class MobileClientError extends Error {}
// The services' own errors carry wording meant for the client; pass it through, and nothing else.
export const clientMessage = (e: unknown): string | null =>
  e instanceof MobileClientError || e instanceof ContentError || e instanceof DeliverableError || e instanceof SupportError || e instanceof LedgerError ? e.message : null;

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

async function openInvoices(db: Db, clientId: string) {
  const all = await portalInvoices(db, clientId);
  return all.map((i) => {
    const balance = i.total.sub(i.amountPaid).sub(i.creditedAmount);
    return {
      id: i.id, number: i.number, status: i.status, currency: i.currency, issueDate: day(i.issueDate), dueDate: day(i.dueDate),
      total: formatMoney(i.total, i.currency), balance: formatMoney(balance, i.currency), balanceValue: Number(balance), owed: balance.gt(0),
    };
  });
}

// Content posts waiting for the client, and project work waiting for a decision.
async function waiting(db: Db, clientId: string) {
  const [deliverables, posts] = await Promise.all([portalDeliverables(db, clientId), clientContent(db, clientId)]);
  return { deliverables: deliverables.filter((d) => d.status === "PENDING"), posts: posts.filter((p) => p.status === "CLIENT_REVIEW") };
}

export async function clientHome(db: Db, c: ClientCaller) {
  const [client, invoices, projects, w, requests, unread] = await Promise.all([
    db.client.findFirst({ where: { id: c.clientId, organizationId: c.organizationId }, select: { name: true } }),
    openInvoices(db, c.clientId),
    portalProjects(db, c.clientId),
    waiting(db, c.clientId),
    portalRequests(db, c.clientId),
    unreadCount(db, c.id),
  ]);
  if (!client) throw new MobileClientError("Your client account was not found.");
  const owed = new Map<string, number>();
  for (const i of invoices) if (i.owed) owed.set(i.currency, (owed.get(i.currency) ?? 0) + i.balanceValue);
  return {
    clientName: client.name,
    manager: await portalManager(db, c.clientId),
    outstanding: [...owed].map(([currency, v]) => formatMoney(v, currency)),
    activeProjects: projects.filter((p) => p.status === "ACTIVE").length,
    approvalsWaiting: w.deliverables.length + w.posts.length,
    openRequests: requests.filter((r) => r.status !== "CLOSED" && r.status !== "RESOLVED").length,
    unread,
  };
}

export async function clientProjects(db: Db, c: ClientCaller) {
  return (await portalProjects(db, c.clientId)).map((p) => ({ id: p.id, number: p.number, name: p.name, status: p.status, deadline: day(p.deadline), progress: p.progress, visibleTasks: p.tasks.length }));
}

export async function clientProject(db: Db, c: ClientCaller, projectId: string) {
  const p = await portalProject(db, c.clientId, projectId);
  if (!p) return null;
  return {
    id: p.id, number: p.number, name: p.name, status: p.status, deadline: day(p.deadline), startDate: day(p.startDate), scope: p.scope, progress: p.progress,
    manager: p.manager?.name ?? null,
    tasks: p.tasks.map((t) => ({ id: t.id, title: t.title, status: t.status, dueDate: day(t.dueDate), comments: t.comments.map((m) => ({ id: m.id, body: m.body, at: m.at.toISOString(), author: m.author, mine: m.mine })) })),
  };
}

// Same as the portal: save the shared comment, then tell the team about it.
export async function clientComment(db: Db, c: ClientCaller, taskId: string, body: string) {
  const comment = await portalAddComment(db, { clientId: c.clientId, userId: c.id, taskId, body });
  await clientCommented(db, { organizationId: c.organizationId, taskId, commentId: comment.id, userId: c.id });
  return comment;
}

export const clientInvoices = (db: Db, c: ClientCaller) => openInvoices(db, c.clientId);

export async function clientApprovals(db: Db, c: ClientCaller) {
  const w = await waiting(db, c.clientId);
  return {
    deliverables: w.deliverables.map((d) => ({ id: d.id, title: d.title, project: d.projectName, version: d.version, description: d.description, link: d.link, sentAt: day(d.requestedAt) })),
    posts: w.posts.map((p) => ({ id: p.id, title: p.title, platforms: p.platforms.length ? p.platforms : [p.platform], postType: p.postType, plannedDate: p.plannedDate, plannedTime: p.plannedTime, copy: p.copy, hashtags: p.hashtags })),
  };
}

// One decision from the phone: approve, or ask for changes with a note. Each goes through the owning service, which checks
// the item belongs to this client and notifies the team.
export async function clientDecide(db: Db, c: ClientCaller, p: { type: string; id: string; decision: string; note: string }) {
  if (p.decision !== "approve" && p.decision !== "changes") throw new MobileClientError("Choose approve or request changes.");
  if (p.type === "deliverable") {
    await decide(db, { organizationId: c.organizationId, clientId: c.clientId, userId: c.id, id: p.id, decision: p.decision === "approve" ? "APPROVE" : "CHANGES", note: p.note });
    return;
  }
  if (p.type === "post") {
    if (p.decision === "changes" && p.note.trim().length < 5) throw new MobileClientError("Say what you would like changed.");
    await transition(db, { organizationId: c.organizationId, id: p.id, actor: { id: c.id, type: "CLIENT", clientId: c.clientId }, to: p.decision === "approve" ? "APPROVED" : "CHANGES_REQUESTED", comment: p.note });
    return;
  }
  throw new MobileClientError("Unknown item.");
}

// "Approve all" posts waiting for this client
export async function clientApproveAllPosts(db: Db, c: ClientCaller) {
  const ids = (await waiting(db, c.clientId)).posts.map((p) => p.id);
  if (ids.length === 0) throw new MobileClientError("No posts are waiting for you.");
  return bulkTransition(db, { organizationId: c.organizationId, ids, actor: { id: c.id, type: "CLIENT", clientId: c.clientId }, to: "APPROVED" });
}

export async function clientRequests(db: Db, c: ClientCaller) {
  return (await portalRequests(db, c.clientId)).map((r) => ({ id: r.id, number: r.number, subject: r.subject, status: r.status, priority: r.priority, updatedAt: r.updatedAt.toISOString() }));
}

export async function clientRequest(db: Db, c: ClientCaller, id: string) {
  const r = await portalRequest(db, c.clientId, id);
  if (!r) return null;
  return { id: r.id, number: r.number, subject: r.subject, status: r.status, priority: r.priority, messages: r.messages.map((m) => ({ id: m.id, body: m.body, at: m.at.toISOString(), author: m.author, mine: m.mine })) };
}

export const clientNewRequest = (db: Db, c: ClientCaller, p: { subject: string; body: string; priority: string; projectId: string | null }) =>
  createRequest(db, { organizationId: c.organizationId, clientId: c.clientId, userId: c.id, subject: p.subject, body: p.body, priority: p.priority === "HIGH" ? "HIGH" : "NORMAL", projectId: p.projectId });

export const clientRequestReply = (db: Db, c: ClientCaller, requestId: string, body: string) =>
  clientReply(db, { organizationId: c.organizationId, clientId: c.clientId, userId: c.id, requestId, body });
