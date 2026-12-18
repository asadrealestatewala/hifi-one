import { describe, expect, it } from "vitest";
import { RemoteError, fetchRemoteImage, imageSignatureOk, isPrivateAddress, pickAttachment, receivedEmailId, resendAttachments, signImage, type ReceivedAttachment } from "./mail-remote";

const SECRET = "x".repeat(40);
const png = (status = 200, headers: Record<string, string> = { "content-type": "image/png" }) => new Response(status >= 300 && status < 400 ? null : new Uint8Array([137, 80, 78, 71]), { status, headers });

describe("pictures from the sender's servers", () => {
  it("only loads addresses signed for that message", () => {
    const sig = signImage(SECRET, "m1", "https://a.example/x.png");
    expect(imageSignatureOk(SECRET, "m1", "https://a.example/x.png", sig)).toBe(true);
    expect(imageSignatureOk(SECRET, "m2", "https://a.example/x.png", sig)).toBe(false);
    expect(imageSignatureOk(SECRET, "m1", "https://a.example/y.png", sig)).toBe(false);
    expect(imageSignatureOk(SECRET, "m1", "https://a.example/x.png", "nope")).toBe(false);
  });

  it("recognises private network addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "169.58.248.204", "2606:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });

  it("refuses this server's own network, odd ports, non-pictures and SVG", async () => {
    const pub = async () => ["93.184.216.34"];
    const fetcher = (async () => png()) as unknown as typeof fetch;
    await expect(fetchRemoteImage("http://localhost/x.png", { resolve: async () => ["127.0.0.1"], fetcher })).rejects.toBeInstanceOf(RemoteError);
    await expect(fetchRemoteImage("http://169.254.169.254/latest", { resolve: pub, fetcher })).rejects.toBeInstanceOf(RemoteError);
    await expect(fetchRemoteImage("https://a.example:8080/x.png", { resolve: pub, fetcher })).rejects.toBeInstanceOf(RemoteError);
    await expect(fetchRemoteImage("file:///etc/passwd", { resolve: pub, fetcher })).rejects.toBeInstanceOf(RemoteError);
    await expect(fetchRemoteImage("https://a.example/x.svg", { resolve: pub, fetcher: (async () => png(200, { "content-type": "image/svg+xml" })) as unknown as typeof fetch })).rejects.toBeInstanceOf(RemoteError);
    await expect(fetchRemoteImage("https://a.example/x", { resolve: pub, fetcher: (async () => png(200, { "content-type": "text/html" })) as unknown as typeof fetch })).rejects.toBeInstanceOf(RemoteError);
    const ok = await fetchRemoteImage("https://a.example/x.png", { resolve: pub, fetcher });
    expect(ok.contentType).toBe("image/png");
  });

  it("checks every redirect, so a public address cannot bounce to a private one", async () => {
    const resolve = async (h: string) => (h === "inside.example" ? ["10.0.0.5"] : ["93.184.216.34"]);
    const fetcher = (async (u: string) => (u.startsWith("https://a.example") ? png(302, { location: "http://inside.example/secret" }) : png())) as unknown as typeof fetch;
    await expect(fetchRemoteImage("https://a.example/x.png", { resolve, fetcher })).rejects.toThrow(/private networks/);
  });
});

describe("attachments of received mail", () => {
  const a = (filename: string, id = filename): ReceivedAttachment => ({ id, filename, size: 10, contentType: "application/pdf", contentId: null, downloadUrl: `https://cdn.resend.app/x/${id}` });

  it("finds the Resend email behind a received message only", () => {
    expect(receivedEmailId("in:abc-123:mb1")).toBe("abc-123");
    expect(receivedEmailId("re_sent_id")).toBeNull();
    expect(receivedEmailId(null)).toBeNull();
  });

  it("matches stored names to the service's files, including repeated names", () => {
    const list = [a("cv.pdf", "1"), a("photo.jpg", "2"), a("cv.pdf", "3")];
    const names = ["cv.pdf", "photo.jpg", "cv.pdf"];
    expect(pickAttachment(list, names, 0)?.id).toBe("1");
    expect(pickAttachment(list, names, 1)?.id).toBe("2");
    expect(pickAttachment(list, names, 2)?.id).toBe("3");
    expect(pickAttachment(list, names, 3)).toBeNull();
  });

  it("downloads only from the mail service's own file host", async () => {
    const fetcher = (async () => new Response("PDF")) as unknown as typeof fetch;
    const src = resendAttachments("re_test", fetcher);
    expect((await src.download(a("cv.pdf"))).toString()).toBe("PDF");
    await expect(src.download({ ...a("cv.pdf"), downloadUrl: "https://evil.example/cv.pdf" })).rejects.toBeInstanceOf(RemoteError);
    await expect(src.download({ ...a("cv.pdf"), size: 41 * 1024 * 1024 })).rejects.toThrow(/too large/);
  });

  it("reads the service's attachment list", async () => {
    const fetcher = (async () => Response.json({ data: [{ id: "a1", filename: "cv.pdf", size: 12, content_type: "application/pdf", content_id: "<img001>", download_url: "https://cdn.resend.app/e/a1" }] })) as unknown as typeof fetch;
    const list = await resendAttachments("re_test", fetcher).list("e1");
    expect(list).toEqual([{ id: "a1", filename: "cv.pdf", size: 12, contentType: "application/pdf", contentId: "img001", downloadUrl: "https://cdn.resend.app/e/a1" }]);
  });
});
