import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { setKey } from "./integration-keys";
import { leadPages, orgForFeedToken, searchOpportunities } from "./search-opportunities";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://hifi:hifi_local_dev@localhost:54329/hifi_one_test";
const db = new PrismaClient({ datasourceUrl: url });
process.env.SESSION_SECRET = process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32 ? process.env.SESSION_SECRET : "t".repeat(48);
const TODAY = "2026-12-10";
const TOKEN = "a".repeat(20) + "0123456789abcdef0123456789";
let org: string, other: string, user: string;

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "SearchTerm","IntegrationKey","LeadActivity","Lead","LeadSource","PipelineStage","User","Organization" CASCADE');
  org = (await db.organization.create({ data: { name: "Feed Org" } })).id;
  other = (await db.organization.create({ data: { name: "Other Org" } })).id;
  user = (await db.user.create({ data: { organizationId: org, email: "o@f.test", name: "Owner", passwordHash: "x" } })).id;
  const stage = (await db.pipelineStage.create({ data: { organizationId: org, name: "New", sortOrder: 1 } })).id;
  const source = (await db.leadSource.create({ data: { organizationId: org, name: "Website", keyHash: "h-feed" } })).id;
  for (const [name, landingUrl] of [["A", "https://hifimarketing.co/site/uk?x=1"], ["B", "https://hifimarketing.co/site/uk"], ["C", "https://hifimarketing.co/site/us"]]) await db.lead.create({ data: { organizationId: org, name, stageId: stage, leadSourceId: source, landingUrl } });
  const t = (o: string, date: string, kind: string, term: string, country: string, impressions: number, position: number) => ({ organizationId: o, engine: "GOOGLE", date, kind, term, country, clicks: 0, impressions, position });
  await db.searchTerm.createMany({ data: [
    t(org, "2026-12-05", "QUERY", "web design milton keynes", "gbr", 25, 14),
    t(org, "2026-12-05", "QUERY", "website cost usa", "usa", 40, 31),
    t(org, "2026-10-01", "QUERY", "old term", "usa", 400, 30),
    t(org, "2026-12-05", "PAGE", "https://hifimarketing.co/site/uk", "gbr", 30, 11),
    t(org, "2026-11-01", "PAGE", "https://hifimarketing.co/site/uk", "gbr", 30, 6),
    t(other, "2026-12-05", "QUERY", "other org term", "usa", 90, 20),
  ] });
});
afterAll(async () => { await db.$disconnect(); });

describe("content ideas and the search feed", () => {
  it("lists ideas and slipping pages per country from the last 28 days, for this organization only", async () => {
    const o = await searchOpportunities(db, { organizationId: org, today: TODAY });
    expect(o.hasData).toBe(true);
    expect(o.markets.us.ideas.map((i) => i.term)).toEqual(["website cost usa"]);
    expect(o.markets.uk.ideas).toEqual([{ term: "web design milton keynes", impressions: 25, clicks: 0, position: 14, action: "strengthen" }]);
    expect(o.markets.uk.slipping.map((s) => [s.path, s.positionBefore, s.positionNow])).toEqual([["/site/uk", 6, 11]]);
  });

  it("counts leads by first page without names or contact details", async () => {
    const p = await leadPages(db, { organizationId: org, today: TODAY });
    expect(p).toEqual([{ path: "/site/uk", leads: 2 }, { path: "/site/us", leads: 1 }]);
    expect(JSON.stringify(p)).not.toMatch(/"name"|email|phone/);
  });

  it("opens the feed only for the exact saved token: none saved, wrong, short or another organization's token are refused", async () => {
    expect(await orgForFeedToken(db, TOKEN, {})).toBeNull();
    await expect(setKey(db, { organizationId: org, provider: "SEARCH_FEED_TOKEN", value: "too-short-token", userId: user })).rejects.toThrow(/32 to 400/);
    await setKey(db, { organizationId: org, provider: "SEARCH_FEED_TOKEN", value: TOKEN, userId: user });
    expect(await orgForFeedToken(db, TOKEN, {})).toBe(org);
    expect(await orgForFeedToken(db, TOKEN.slice(0, -1) + "x", {})).toBeNull();
    expect(await orgForFeedToken(db, "", {})).toBeNull();
    expect(await orgForFeedToken(db, "short", {})).toBeNull();
    expect(other).not.toBe(org);
  });
});
