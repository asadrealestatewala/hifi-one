import { describe, expect, it } from "vitest";
import { cleanMailText, decodeEntities, htmlToText, prepareMailHtml, type ImageRewrite } from "./mail-html";

const rw = (images = false): ImageRewrite => ({ images, remote: (u) => `/proxy?u=${encodeURIComponent(u)}`, inline: (cid) => `/inline/${cid}` });

describe("plain text of received mail", () => {
  it("decodes named and numbered codes", () => {
    expect(decodeEntities("UPS Worldwide Express&reg; &amp; more &#169; &#x2122; &unknown;")).toBe("UPS Worldwide Express® & more © ™ &unknown;");
  });

  it("removes invisible padding, embedded pictures and blank runs (the UPS email as it was shown)", () => {
    const raw = "UPS Payment Information\n\n\n\n\n\n      UPS Worldwide Express&reg;\n\n&#8203;\n\n\n        Fees to Pay: $79\n&#8203;\n";
    expect(cleanMailText(raw)).toBe("UPS Payment Information\n\nUPS Worldwide Express®\n\nFees to Pay: $79");
    expect(cleanMailText("IARC [data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAbQAAAB+CAYAAABMMOQg==] Live Rating")).toBe("IARC Live Rating");
    expect(cleanMailText("Hi\u200C\u00A0\u034F there")).toBe("Hi there");
  });

  it("turns designed mail into readable text", () => {
    const html = "<html><head><style>p{color:red}</style><title>x</title></head><body><p>Hello&nbsp;Asad</p><ul><li>One</li><li>Two</li></ul><table><tr><td>A</td><td>B</td></tr></table><script>alert(1)</script></body></html>";
    expect(htmlToText(html)).toBe("Hello Asad\n\n• One\n• Two\nA B");
  });
});

describe("designed (HTML) version of received mail", () => {
  it("removes scripts, frames, forms, event handlers and script links", () => {
    const { html } = prepareMailHtml('<body onload="x()"><script>steal()</script><iframe src="https://evil.example"></iframe><form action="https://evil.example"><input name="p"></form><a href="javascript:alert(1)" onclick="y()">bad</a><a href="https://ups.com/track">ok</a><img src="x" onerror="z()"><svg><script>q()</script></svg></body>', rw());
    expect(html).not.toMatch(/<script|steal|<iframe|<form|<input|javascript:|onload|onclick|onerror/i);
    expect(html).toContain('<a href="https://ups.com/track" target="_blank" rel="noopener noreferrer nofollow">ok</a>');
    expect(html).toContain('<a target="_blank" rel="noopener noreferrer nofollow">bad</a>');
  });

  it("holds back pictures from the sender's servers until asked, and then loads them through Hifi One", () => {
    const mail = '<style>.h{background:url("https://track.example/bg.png")}</style><img src="https://track.example/open.gif"><img src="//cdn.example/logo.png"><div style="background-image:url(https://x.example/a.jpg)">t</div><img src="cid:logo123"><img src="data:image/png;base64,AAAA">';
    const off = prepareMailHtml(mail, rw(false));
    expect(off.heldImages).toBe(4);
    expect(off.html).not.toMatch(/track\.example|cdn\.example|x\.example/);
    expect(off.html).toContain('src="/inline/logo123"');
    expect(off.html).toContain('src="data:image/png;base64,AAAA"');
    const on = prepareMailHtml(mail, rw(true));
    expect(on.heldImages).toBe(0);
    expect(on.html).toContain(`src="/proxy?u=${encodeURIComponent("https://track.example/open.gif")}"`);
    expect(on.html).toContain(encodeURIComponent("https://cdn.example/logo.png"));
    expect(on.html).not.toMatch(/src="https?:/);
  });

  it("never lets SVG or script data addresses in as pictures, and drops srcset and @import", () => {
    const { html } = prepareMailHtml('<img src="data:image/svg+xml;base64,PHN2Zz4="><img srcset="https://a.example/1.png 2x" src="data:text/html;base64,PHNjcmlwdD4="><style>@import url(https://evil.example/x.css); p{color:red}</style>', rw(true));
    expect(html).not.toMatch(/svg\+xml|text\/html|srcset|@import|evil\.example/);
    expect(html).toContain("p{color:red}");
  });

  it("makes a complete page with no referrer and links opening in a new tab", () => {
    const { html } = prepareMailHtml("<p>Hi</p>", rw());
    expect(html).toMatch(/^<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><base target="_blank">/);
    expect(html).toContain("<body><p>Hi</p></body></html>");
  });
});
