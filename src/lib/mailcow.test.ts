import { describe, expect, it } from "vitest";
import { MailServerError, mailAppSettings, mailServerUrl, mailcowClient } from "./mailcow";
import { RESERVED_LOCAL_PARTS, proposeLocalPart, staffSignature } from "./staff-mail";

type Call = { url: string; init: RequestInit };
const fake = (answers: { status?: number; body: unknown }[]) => {
  const calls: Call[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const a = answers.shift() ?? { body: [{ type: "success" }] };
    return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
  }) as unknown as typeof fetch;
  return { f, calls };
};

describe("mailcow client", () => {
  it("creates a mailbox with the API key header and the expected body", async () => {
    const { f, calls } = fake([{ body: [{ type: "success", msg: ["mailbox_added"] }] }]);
    await mailcowClient("KEY-1", "http://mc.local", f).addMailbox({ localPart: "sara", domain: "co.test", name: "Sara Khan", password: "Secret123secret", quotaMb: 5120 });
    expect(calls[0].url).toBe("http://mc.local/api/v1/add/mailbox");
    expect((calls[0].init.headers as Record<string, string>)["X-API-Key"]).toBe("KEY-1");
    const body = JSON.parse(String(calls[0].init.body));
    expect(body).toMatchObject({ local_part: "sara", domain: "co.test", name: "Sara Khan", quota: "5120", password: "Secret123secret", password2: "Secret123secret", active: "1" });
  });

  it("pauses sign-in with active 2 through edit/mailbox", async () => {
    const { f, calls } = fake([]);
    await mailcowClient("K", "http://mc.local", f).setActive("sara@co.test", 2);
    expect(calls[0].url).toBe("http://mc.local/api/v1/edit/mailbox");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ items: ["sara@co.test"], attr: { active: "2" } });
  });

  it("reports a refusal, a bad key and an unreachable server honestly", async () => {
    const refused = fake([{ body: [{ type: "danger", msg: ["object_exists", "sara@co.test"] }] }]);
    await expect(mailcowClient("K", "http://x", refused.f).setName("sara@co.test", "S")).rejects.toThrow(/refused.*object_exists/);
    const badKey = fake([{ status: 401, body: {} }]);
    await expect(mailcowClient("K", "http://x", badKey.f).exists("a@b.c")).rejects.toThrow(/API key/);
    const down = (async () => { throw new Error("ECONNREFUSED"); }) as unknown as typeof fetch;
    await expect(mailcowClient("K", "http://x", down).exists("a@b.c")).rejects.toBeInstanceOf(MailServerError);
  });

  it("tells whether a mailbox exists", async () => {
    const yes = fake([{ body: { username: "sara@co.test" } }]);
    expect(await mailcowClient("K", "http://x", yes.f).exists("sara@co.test")).toBe(true);
    const no = fake([{ body: [] }]);
    expect(await mailcowClient("K", "http://x", no.f).exists("sara@co.test")).toBe(false);
  });

  it("uses the local Mailcow port and mx host by default", () => {
    expect(mailServerUrl({})).toBe("http://127.0.0.1:8080");
    expect(mailServerUrl({ MAILCOW_API_URL: "https://mx.example.test/" })).toBe("https://mx.example.test");
    expect(mailAppSettings({}).host).toBe("mx.hifimarketing.co");
  });
});

describe("staff address rules", () => {
  it("prefers firstname, then firstname.lastname, then a number", () => {
    expect(proposeLocalPart("Sara Khan", new Set())).toBe("sara");
    expect(proposeLocalPart("Sara Khan", new Set(["sara"]))).toBe("sara.khan");
    expect(proposeLocalPart("Sara Ahmed Khan", new Set(["sara", "sara.khan"]))).toBe("sara.khan2");
    expect(proposeLocalPart("Ümair  Qayyum", new Set())).toBe("umair");
  });
  it("never hands out a company address", () => {
    expect(RESERVED_LOCAL_PARTS.has("hr")).toBe(true);
    expect(proposeLocalPart("Hr Ali", new Set())).toBe("hr.ali");
  });
  it("refuses a name with no letters", () => {
    expect(() => proposeLocalPart("--", new Set())).toThrow(/no letters/);
  });
  it("builds the signature from the HR record and skips empty lines", () => {
    expect(staffSignature({ name: "Sara Khan", designation: "Designer", company: "Hifi Marketing", website: null })).toBe("Sara Khan\nDesigner\nHifi Marketing");
  });
});
