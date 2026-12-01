import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { removeSubscription, saveSubscription } from "./web-push";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
let staff: string, client: string;
const sub = (n: string) => ({ endpoint: `https://web.push.apple.com/${n}`, keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u", auth: "tBHItJI5svbpez7KI4CCXg" } });
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X)";

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "WebPushSubscription","User","Organization" CASCADE');
  const org = (await db.organization.create({ data: { name: "Push Org" } })).id;
  staff = (await db.user.create({ data: { organizationId: org, name: "Staff", email: "staff@push.test", passwordHash: "x" } })).id;
  client = (await db.user.create({ data: { organizationId: org, name: "Client", email: "client@push.test", passwordHash: "x", userType: "CLIENT" } })).id;
});
afterAll(async () => { await db.$disconnect(); });

describe("alerts on a device", () => {
  it("saves one row per browser, labelled by device", async () => {
    await saveSubscription(db, staff, sub("a"), IPHONE);
    await saveSubscription(db, staff, sub("a"), IPHONE);
    const rows = await db.webPushSubscription.findMany({ where: { userId: staff } });
    expect(rows).toHaveLength(1);
    expect(rows[0].device).toBe("iPhone");
  });

  it("moves a shared phone to whoever signed in on it last", async () => {
    await saveSubscription(db, client, sub("a"), IPHONE);
    expect(await db.webPushSubscription.count({ where: { userId: staff } })).toBe(0);
    expect(await db.webPushSubscription.count({ where: { userId: client } })).toBe(1);
  });

  it("does not let one person turn off another person's alerts (denied case)", async () => {
    const r = await removeSubscription(db, staff, sub("a").endpoint);
    expect(r.count).toBe(0);
    expect(await db.webPushSubscription.count({ where: { userId: client } })).toBe(1);
    expect((await removeSubscription(db, client, sub("a").endpoint)).count).toBe(1);
  });
});
