// Links kept on a project, such as the Client's own Google Drive folder of brand files and photos.
// The project team sees every link on the project's Assets section; links marked for the Client also show on the project page in the Client portal.
// Free of Next.js imports so it can be tested against the database.
import type { PrismaClient } from "@prisma/client";
import { type FileActor, projectAssetRights } from "./file-access";
import { notify } from "./notifications";

export class LinkError extends Error {}

const clean = (s: string, max: number) => s.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);

// Only ordinary web addresses: http(s), no user name or password in them. Anything else (javascript:, data:, file:) is refused.
export function cleanUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw || raw.length > 1000) return null;
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password || !u.hostname.includes(".")) return null;
  return u.toString();
}

export async function addLink(db: PrismaClient, actor: FileActor, p: { projectId: string; label: string; url: string; sharedWithClient: boolean }) {
  if (!(await projectAssetRights(db, actor, p.projectId)).manage) throw new LinkError("Only the project manager can add links to this project.");
  const project = await db.project.findFirst({ where: { id: p.projectId, organizationId: actor.organizationId }, select: { id: true, name: true, clientId: true } });
  if (!project) throw new LinkError("That project no longer exists.");
  const url = cleanUrl(p.url);
  if (!url) throw new LinkError("Enter a full web address, for example https://drive.google.com/…");
  const label = clean(p.label, 120) || (new URL(url).hostname.includes("drive.google.com") ? "Google Drive folder" : new URL(url).hostname);
  const shared = p.sharedWithClient && Boolean(project.clientId);
  const link = await db.projectLink.create({ data: { organizationId: actor.organizationId, projectId: project.id, label, url, sharedWithClient: shared, createdById: actor.id } });
  if (shared && project.clientId) {
    // The Client's portal users hear about it once, with a link to the project page
    const people = await db.user.findMany({ where: { organizationId: actor.organizationId, clientId: project.clientId, userType: "CLIENT", active: true }, select: { id: true } });
    for (const u of people) await notify(db, u.id, { kind: "portal.project_link", title: `New link on ${project.name}`, body: label, link: `/portal/projects/${project.id}#files`, dedupeKey: `project-link:${link.id}:${u.id}` });
  }
  return link;
}

export async function setLinkSharing(db: PrismaClient, actor: FileActor, p: { projectId: string; linkId: string; shared: boolean }) {
  if (!(await projectAssetRights(db, actor, p.projectId)).manage) throw new LinkError("Only the project manager can choose what the Client sees.");
  const project = await db.project.findFirst({ where: { id: p.projectId, organizationId: actor.organizationId }, select: { clientId: true } });
  if (p.shared && !project?.clientId) throw new LinkError("This project has no Client, so there is no portal to show the link in.");
  const r = await db.projectLink.updateMany({ where: { id: p.linkId, projectId: p.projectId, organizationId: actor.organizationId, deletedAt: null }, data: { sharedWithClient: p.shared } });
  if (r.count === 0) throw new LinkError("That link no longer exists.");
}

export async function removeLink(db: PrismaClient, actor: FileActor, p: { projectId: string; linkId: string }) {
  if (!(await projectAssetRights(db, actor, p.projectId)).manage) throw new LinkError("Only the project manager can remove links.");
  const r = await db.projectLink.updateMany({ where: { id: p.linkId, projectId: p.projectId, organizationId: actor.organizationId, deletedAt: null }, data: { deletedAt: new Date() } });
  if (r.count === 0) throw new LinkError("That link no longer exists.");
}

// Every live link on a project, for people who can read the project's library.
export async function teamLinks(db: PrismaClient, actor: FileActor, projectId: string) {
  if (!(await projectAssetRights(db, actor, projectId)).read) return [];
  return db.projectLink.findMany({ where: { projectId, organizationId: actor.organizationId, deletedAt: null }, orderBy: { createdAt: "asc" } });
}

// What the Client sees: shown links on a project that belongs to them. The Client comes from the session, never from the request.
export async function clientLinks(db: PrismaClient, p: { organizationId: string; clientId: string; projectId: string }) {
  return db.projectLink.findMany({
    where: { projectId: p.projectId, organizationId: p.organizationId, deletedAt: null, sharedWithClient: true, project: { clientId: p.clientId } },
    orderBy: { createdAt: "asc" }, select: { id: true, label: true, url: true },
  });
}
