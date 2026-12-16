import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import type { FileActor } from "./file-access";
import { LinkError, addLink, cleanUrl, clientLinks, removeLink, setLinkSharing, teamLinks } from "./project-links";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
let org: string, other: string, project: string, noClientProject: string, clientA: string, clientB: string, portalUserA: string;
let pm: FileActor, member: FileActor, outsider: FileActor, otherOrg: FileActor;

const actor = (id: string, organizationId: string, perms: string[]): FileActor => ({ id, organizationId, userType: "EMPLOYEE", clientId: null, vendorId: null, permissions: new Set(perms) });
const DRIVE = "https://drive.google.com/drive/folders/1oAgvvmF9MtWKjyWv695aPbmlUXNVZGdh";

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "ProjectLink","Notification","ProjectMember","Project","Client","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Links Org" } })).id;
  other = (await db.organization.create({ data: { name: "Other Org" } })).id;
  clientA = (await db.client.create({ data: { organizationId: org, name: "HB Elan" } })).id;
  clientB = (await db.client.create({ data: { organizationId: org, name: "Someone else" } })).id;
  const mk = async (email: string, o: string, extra: object = {}) => (await db.user.create({ data: { organizationId: o, email, name: email.split("@")[0], passwordHash: "x", ...extra } })).id;
  const pmId = await mk("pm@l.test", org), memberId = await mk("member@l.test", org), outId = await mk("out@l.test", org), oId = await mk("o@l.test", other);
  portalUserA = await mk("babar@l.test", org, { userType: "CLIENT", clientId: clientA });
  await mk("old@l.test", org, { userType: "CLIENT", clientId: clientA, active: false });
  project = (await db.project.create({ data: { organizationId: org, number: "P-1", name: "Marketing retainer", clientId: clientA, managerId: pmId, members: { create: { userId: memberId } } } })).id;
  noClientProject = (await db.project.create({ data: { organizationId: org, number: "P-2", name: "Internal", managerId: pmId } })).id;
  pm = actor(pmId, org, ["projects.view", "tasks.edit"]);
  member = actor(memberId, org, ["projects.view", "tasks.edit"]);
  outsider = actor(outId, org, ["projects.view", "tasks.edit"]);
  otherOrg = actor(oId, other, ["projects.view", "projects.manage", "projects.view_all"]);
});
afterAll(async () => { await db.$disconnect(); });

describe("project links", () => {
  it("accepts only ordinary web addresses", () => {
    expect(cleanUrl(DRIVE)).toBe(DRIVE);
    expect(cleanUrl("drive.google.com/drive/folders/abc")).toBe("https://drive.google.com/drive/folders/abc");
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "https://user:pw@evil.test/", "localhost", ""]) expect(cleanUrl(bad)).toBeNull();
  });

  it("lets the project manager add the Client's Drive folder; team and Client both see it, and the Client is told once", async () => {
    const l = await addLink(db, pm, { projectId: project, label: "", url: DRIVE, sharedWithClient: true });
    expect(l.label).toBe("Google Drive folder");
    expect(l.sharedWithClient).toBe(true);
    expect((await teamLinks(db, member, project)).map((x) => x.url)).toEqual([DRIVE]);
    expect((await clientLinks(db, { organizationId: org, clientId: clientA, projectId: project })).map((x) => x.url)).toEqual([DRIVE]);
    const notes = await db.notification.findMany({ where: { kind: "portal.project_link" } });
    expect(notes.map((n) => n.userId)).toEqual([portalUserA]); // the inactive portal user is not told
    expect(notes[0].link).toBe(`/portal/projects/${project}#files`);
  });

  it("keeps team-only links out of the portal, and hiding or removing takes effect at once", async () => {
    const internal = await addLink(db, pm, { projectId: project, label: "Raw shoot", url: "https://example.com/raw", sharedWithClient: false });
    expect((await clientLinks(db, { organizationId: org, clientId: clientA, projectId: project })).some((x) => x.id === internal.id)).toBe(false);
    const shared = (await teamLinks(db, pm, project)).find((x) => x.sharedWithClient)!;
    await setLinkSharing(db, pm, { projectId: project, linkId: shared.id, shared: false });
    expect(await clientLinks(db, { organizationId: org, clientId: clientA, projectId: project })).toEqual([]);
    await setLinkSharing(db, pm, { projectId: project, linkId: shared.id, shared: true });
    await removeLink(db, pm, { projectId: project, linkId: internal.id });
    expect((await teamLinks(db, pm, project)).map((x) => x.id)).toEqual([shared.id]);
  });

  it("never shows a project's links to another Client", async () => {
    expect(await clientLinks(db, { organizationId: org, clientId: clientB, projectId: project })).toEqual([]);
  });

  it("refuses members, outsiders and other organisations, and a Client link on a project without a Client", async () => {
    for (const who of [member, outsider, otherOrg]) {
      await expect(addLink(db, who, { projectId: project, label: "x", url: DRIVE, sharedWithClient: true })).rejects.toBeInstanceOf(LinkError);
    }
    const l = (await teamLinks(db, pm, project))[0];
    await expect(removeLink(db, member, { projectId: project, linkId: l.id })).rejects.toBeInstanceOf(LinkError);
    expect(await teamLinks(db, outsider, project)).toEqual([]);
    expect(await teamLinks(db, otherOrg, project)).toEqual([]);
    const internal = await addLink(db, pm, { projectId: noClientProject, label: "Docs", url: DRIVE, sharedWithClient: true });
    expect(internal.sharedWithClient).toBe(false); // no Client, so nothing to show it to
    await expect(setLinkSharing(db, pm, { projectId: noClientProject, linkId: internal.id, shared: true })).rejects.toThrow(/no Client/);
    await expect(addLink(db, pm, { projectId: project, label: "x", url: "javascript:alert(1)", sharedWithClient: true })).rejects.toThrow(/web address/);
  });
});
