// Branded email templates: the built-in catalogue and the renderer that turns a template plus variables into an email-client-safe
// HTML message and a plain-text twin. Pure (no database, no Node APIs) so the template editor can preview in the browser with
// exactly the code that sends. Layout rules for email clients: tables for structure, inline styles, a 600px column that becomes
// full width on phones, bulletproof buttons, web-safe fonts, and nothing that needs JavaScript or external CSS.

export type TemplateContent = {
  subject: string;
  preheader?: string | null; // the grey line inboxes show after the subject
  heading: string;
  body: string; // paragraphs separated by a blank line; "- " starts a bullet; **bold**; links are made clickable
  buttonLabel?: string | null;
  buttonUrl?: string | null;
  highlights?: string | null; // up to three lines "Title | text", shown as cards
};

export type Brand = {
  company: string;
  appUrl: string; // absolute, no trailing slash; the logo is loaded from here
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
};

export type StepItem = { title: string; text: string; done?: boolean; current?: boolean };

// The parts of a built-in email that are not free text: a code box, a progress bar, a details card, a checklist.
export type Blocks = {
  label?: string; // small caps text at the top right of the header, e.g. ACCOUNT SECURITY
  code?: string; // variable name holding a one-time code
  progress?: { percent: number; caption: string };
  details?: [label: string, value: string][]; // value may contain {{variables}}; empty rows are left out
  steps?: StepItem[];
  secondary?: { label: string; url: string }; // a quieter second button
};

export type TemplateDef = {
  key: string;
  name: string;
  description: string;
  audience: "Staff" | "Clients" | "Leads" | "Partners";
  defaults: TemplateContent;
  variables: Record<string, string>; // name -> sample value used in the preview and the test email
  blocks?: Blocks;
  buttonUrlVar?: string; // built-in emails link where the system decides; the editor shows the label only
};

export type RenderInput = {
  content: TemplateContent;
  vars: Record<string, string | null | undefined>;
  brand: Brand;
  blocks?: Blocks;
  buttonUrl?: string | null;
  unsubscribeUrl?: string | null;
  footerNote?: string | null;
  signature?: { name: string; title?: string | null; photoUrl?: string | null } | null; // a personal sign-off (discovery call invites)
  pixelUrl?: string | null; // a 1x1 image whose loading records that the email was opened (discovery call invites only)
};

export type Rendered = { subject: string; html: string; text: string };

// ---------- palette (Hifi brand: navy, indigo, the logo red as a thin accent) ----------
const C = {
  page: "#f3f4f8", navy: "#12163a", ink: "#1b1f3b", text: "#454b66", muted: "#7a809b", line: "#e6e8f0",
  primary: "#4a5cf5", primaryDark: "#3846d8", soft: "#eef0ff", softer: "#f7f8ff", red: "#e11d1d", ok: "#127a3c", okSoft: "#e8f6ee",
};
const FONT = "'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

// ---------- text helpers ----------
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const oneLine = (s: string) => s.replace(/[\r\n\0]+/g, " ").replace(/\s+/g, " ").trim();

export const VARIABLE = /\{\{\s*([a-z0-9_]+)\s*\}\}/gi;
export function fill(text: string, vars: Record<string, string | null | undefined>): string {
  return text.replace(VARIABLE, (_, name: string) => vars[name.toLowerCase()] ?? "");
}
export const variablesIn = (text: string) => [...new Set([...text.matchAll(VARIABLE)].map((m) => m[1].toLowerCase()))];

// In a link, a variable that is the whole address (or its start) goes in as written; anywhere else its value is encoded, so
// "mailto:{{owner_email}}?subject=About {{service}}" stays one valid address whatever the values contain.
export function fillUrl(url: string, vars: Record<string, string | null | undefined>): string {
  return url.trim().replace(VARIABLE, (_, name: string, at: number) => {
    const val = vars[name.toLowerCase()] ?? "";
    return at === 0 ? val.trim() : encodeURIComponent(val).replace(/%40/g, "@");
  }).replace(/ /g, "%20");
}

// Links in the body and buttons may only be web or mail links, never javascript: and friends.
export function safeUrl(raw: string | null | undefined): string | null {
  const u = (raw ?? "").trim();
  if (!u) return null;
  if (/^(https?:\/\/|mailto:)/i.test(u) && !/[\s<>"']/.test(u)) return u;
  return null;
}

function inline(escaped: string): string {
  return escaped
    .replace(/\*\*(.+?)\*\*/g, `<strong style="color:${C.ink};">$1</strong>`)
    .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, `<a href="$1" style="color:${C.primary};text-decoration:underline;">$1</a>`);
}

// Body text -> HTML paragraphs and bullet lists. Everything is escaped first, so a variable can never inject markup.
export function bodyHtml(text: string): string {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const p = `margin:0 0 16px;font-family:${FONT};font-size:15px;line-height:24px;color:${C.text};`;
  return blocks.map((b) => {
    const lines = b.split("\n");
    if (lines.every((l) => /^\s*[-•]\s+/.test(l))) {
      const items = lines.map((l) => `<tr><td valign="top" style="padding:0 10px 8px 0;font-family:${FONT};font-size:15px;line-height:24px;color:${C.primary};">&#9679;</td><td style="padding:0 0 8px;font-family:${FONT};font-size:15px;line-height:24px;color:${C.text};">${inline(esc(l.replace(/^\s*[-•]\s+/, "")))}</td></tr>`).join("");
      return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;">${items}</table>`;
    }
    return `<p style="${p}">${lines.map((l) => inline(esc(l))).join("<br>")}</p>`;
  }).join("\n");
}

const plain = (text: string) => text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/^\s*•\s+/gm, "- ").trim();

export function parseHighlights(raw: string | null | undefined): { title: string; text: string }[] {
  return (raw ?? "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 3).map((l) => {
    const [title, ...rest] = l.split("|");
    return { title: title.trim(), text: rest.join("|").trim() };
  }).filter((h) => h.title);
}

// ---------- building blocks ----------
function button(label: string, url: string, tone: "primary" | "ghost" = "primary") {
  const bg = tone === "primary" ? C.primary : "#ffffff";
  const fg = tone === "primary" ? "#ffffff" : C.primary;
  const border = C.line;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:8px auto 24px;border-collapse:separate;"><tr>
<td align="center" bgcolor="${bg}" style="border-radius:999px;${tone === "ghost" ? `border:1px solid ${border};` : ""}mso-padding-alt:14px 32px;">
<a href="${esc(url)}" target="_blank" style="display:inline-block;padding:14px 32px;font-family:${FONT};font-size:15px;font-weight:600;line-height:20px;color:${fg};text-decoration:none;border-radius:999px;">${esc(label)}</a>
</td></tr></table>`;
}

function codeBox(code: string) {
  const spaced = esc(code).split("").join("&#8202;");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 22px;border-collapse:separate;"><tr>
<td align="center" bgcolor="${C.soft}" style="border-radius:16px;padding:22px 12px;border:1px dashed #c7cdfb;">
<div style="font-family:${FONT};font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${C.muted};margin:0 0 6px;">Your verification code</div>
<div style="font-family:'Courier New',Courier,monospace;font-size:36px;line-height:44px;font-weight:700;letter-spacing:10px;color:${C.navy};">${spaced}</div>
</td></tr></table>`;
}

function progressBar(percent: number, caption: string) {
  const p = Math.max(4, Math.min(100, Math.round(percent)));
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;">
<tr><td style="font-family:${FONT};font-size:13px;color:${C.muted};padding:0 0 8px;">${esc(caption)}</td><td align="right" style="font-family:${FONT};font-size:13px;font-weight:700;color:${C.primary};padding:0 0 8px;">${p}%</td></tr>
<tr><td colspan="2"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-radius:999px;background:${C.line};"><tr>
<td width="${p}%" height="10" bgcolor="${C.primary}" style="border-radius:999px;background:${C.primary};background-image:linear-gradient(90deg,${C.primary},#7b8cff);font-size:0;line-height:0;">&nbsp;</td>
${p < 100 ? `<td width="${100 - p}%" height="10" style="font-size:0;line-height:0;">&nbsp;</td>` : ""}
</tr></table></td></tr></table>`;
}

function detailsCard(rows: [string, string][]) {
  if (!rows.length) return "";
  const body = rows.map(([k, v], i) => `<tr><td style="padding:10px 16px;${i ? `border-top:1px solid ${C.line};` : ""}font-family:${FONT};font-size:13px;color:${C.muted};width:38%;" valign="top">${esc(k)}</td><td style="padding:10px 16px;${i ? `border-top:1px solid ${C.line};` : ""}font-family:${FONT};font-size:14px;font-weight:600;color:${C.ink};" valign="top">${esc(v)}</td></tr>`).join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;border:1px solid ${C.line};border-radius:14px;background:${C.softer};border-collapse:separate;">${body}</table>`;
}

function signatureBlock(sig: { name: string; title?: string | null; photoUrl?: string | null }, brand: Brand) {
  const photo = sig.photoUrl ? safeUrl(/^https?:/i.test(sig.photoUrl) ? sig.photoUrl : `${brand.appUrl.replace(/\/$/, "")}${sig.photoUrl.startsWith("/") ? "" : "/"}${sig.photoUrl}`) : null;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px;"><tr>
${photo ? `<td valign="middle" style="padding:0 14px 0 0;"><img src="${esc(photo)}" width="56" height="56" alt="${esc(sig.name)}" style="display:block;width:56px;height:56px;border-radius:28px;object-fit:cover;"></td>` : ""}
<td valign="middle" style="font-family:${FONT};font-size:15px;line-height:22px;color:${C.text};">Best regards,<br><strong style="color:${C.ink};">${esc(sig.name)}</strong>${sig.title ? `<br><span style="font-size:13px;color:${C.muted};">${esc(sig.title)}, ${esc(brand.company)}</span>` : ""}</td>
</tr></table>`;
}

function highlightCards(items: { title: string; text: string }[]) {
  if (!items.length) return "";
  const icons = ["&#10022;", "&#9670;", "&#10148;"];
  const w = Math.floor(100 / items.length);
  const cells = items.map((h, i) => `<td class="stack" width="${w}%" valign="top" style="padding:0 6px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr><td align="center" bgcolor="${C.softer}" style="border-radius:14px;border:1px solid ${C.line};padding:20px 14px;">
<div style="font-size:22px;line-height:26px;color:${C.primary};margin:0 0 8px;">${icons[i]}</div>
<div style="font-family:${FONT};font-size:15px;font-weight:700;color:${C.ink};margin:0 0 6px;">${esc(h.title)}</div>
${h.text ? `<div style="font-family:${FONT};font-size:13px;line-height:19px;color:${C.text};">${esc(h.text)}</div>` : ""}
</td></tr></table></td>`).join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 12px;"><tr>${cells}</tr></table>`;
}

function stepsSection(steps: StepItem[]) {
  const rows = steps.map((s, i) => {
    const mark = s.done ? `<td width="34" valign="top"><div style="width:26px;height:26px;border-radius:13px;background:${C.ok};color:#fff;font-family:${FONT};font-size:14px;line-height:26px;text-align:center;">&#10003;</div></td>`
      : `<td width="34" valign="top"><div style="width:24px;height:24px;border-radius:13px;border:1px solid ${s.current ? C.primary : "#c9cde0"};color:${s.current ? C.primary : C.muted};font-family:${FONT};font-size:13px;font-weight:700;line-height:24px;text-align:center;">${i + 1}</div></td>`;
    const titleStyle = s.done ? `color:${C.muted};text-decoration:line-through;` : `color:${C.ink};`;
    return `<tr><td style="padding:0 0 10px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr><td bgcolor="#ffffff" style="border-radius:14px;padding:14px 16px;border:1px solid ${s.current ? "#c7cdfb" : C.line};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${mark}<td valign="top">
<div style="font-family:${FONT};font-size:15px;font-weight:700;${titleStyle}">${esc(s.title)}${s.current ? ` <span style="font-size:11px;font-weight:700;color:${C.primary};background:${C.soft};border-radius:999px;padding:2px 8px;">NEXT</span>` : ""}</div>
<div style="font-family:${FONT};font-size:13px;line-height:19px;color:${C.text};">${esc(s.text)}</div>
</td></tr></table></td></tr></table></td></tr>`;
  }).join("");
  return `<tr><td class="px" bgcolor="${C.soft}" style="padding:28px 40px 22px;background:${C.soft};">
<div style="font-family:${FONT};font-size:17px;font-weight:700;color:${C.navy};text-align:center;margin:0 0 16px;">Your onboarding checklist</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table></td></tr>`;
}

// ---------- the whole message ----------
export function renderEmail(i: RenderInput): Rendered {
  const v = i.vars;
  const subject = oneLine(fill(i.content.subject, v)).slice(0, 200) || i.brand.company;
  const heading = oneLine(fill(i.content.heading, v));
  const preheader = oneLine(fill(i.content.preheader ?? "", v));
  const body = fill(i.content.body, v);
  const b = i.blocks ?? {};
  const code = b.code ? (v[b.code] ?? "") : "";
  const details = (b.details ?? []).map(([k, val]) => [k, oneLine(fill(val, v))] as [string, string]).filter(([, val]) => val);
  const btnUrl = safeUrl(i.buttonUrl ?? fillUrl(i.content.buttonUrl ?? "", v));
  const btnLabel = oneLine(fill(i.content.buttonLabel ?? "", v));
  const secondary = b.secondary ? { label: fill(b.secondary.label, v), url: safeUrl(fillUrl(b.secondary.url, v)) } : null;
  const highlights = parseHighlights(fill(i.content.highlights ?? "", v));
  const unsub = safeUrl(i.unsubscribeUrl);
  const logo = `${i.brand.appUrl.replace(/\/$/, "")}/logo.png`;
  const contact = [i.brand.address, i.brand.phone, i.brand.email].filter(Boolean).map((x) => esc(String(x))).join(" &middot; ");
  const site = safeUrl(i.brand.website ? (/^https?:/i.test(i.brand.website) ? i.brand.website : `https://${i.brand.website}`) : null);

  const html = `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
<title>${esc(subject)}</title>
<style>
body{margin:0;padding:0;width:100%!important;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;}
table{border-collapse:collapse;mso-table-lspace:0;mso-table-rspace:0;} img{border:0;outline:none;text-decoration:none;-ms-interpolation-mode:bicubic;}
a{color:${C.primary};}
@media only screen and (max-width:620px){
 .container{width:100%!important;max-width:100%!important;}
 .px{padding-left:22px!important;padding-right:22px!important;}
 .stack{display:block!important;width:100%!important;padding:0 0 12px!important;}
 .h1{font-size:25px!important;line-height:32px!important;}
 .hide-sm{display:none!important;}
}
</style></head>
<body style="margin:0;padding:0;background:${C.page};" bgcolor="${C.page}">
${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${C.page};">${esc(preheader)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}" style="background:${C.page};"><tr><td align="center" style="padding:24px 10px;">
<table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 6px 28px rgba(18,22,58,0.08);">
<tr><td height="4" bgcolor="${C.red}" style="font-size:0;line-height:0;background:${C.red};background-image:linear-gradient(90deg,${C.red},${C.primary});">&nbsp;</td></tr>
<tr><td class="px" bgcolor="${C.navy}" style="padding:18px 40px;background:${C.navy};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="middle"><img src="${esc(logo)}" width="34" height="34" alt="" style="display:inline-block;vertical-align:middle;border-radius:8px;"><span style="font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;vertical-align:middle;padding-left:10px;">${esc(i.brand.company)}</span></td>
${b.label ? `<td class="hide-sm" align="right" valign="middle" style="font-family:${FONT};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#aeb4da;">${esc(b.label)}</td>` : ""}
</tr></table></td></tr>
<tr><td class="px" align="center" style="padding:40px 40px 30px;background:${C.soft};background-image:linear-gradient(180deg,#f3f5ff 0%,#dfe6ff 55%,#ffffff 100%);">
<h1 class="h1" style="margin:0;font-family:${FONT};font-size:30px;line-height:38px;font-weight:800;color:${C.navy};letter-spacing:-0.4px;">${esc(heading)}</h1>
${preheader ? `<p style="margin:12px auto 0;max-width:460px;font-family:${FONT};font-size:16px;line-height:24px;color:${C.text};">${esc(preheader)}</p>` : ""}
</td></tr>
<tr><td class="px" style="padding:12px 40px 12px;">
${b.progress ? progressBar(b.progress.percent, b.progress.caption) : ""}
${code ? codeBox(code) : ""}
${bodyHtml(body)}
${detailsCard(details)}
${btnUrl && btnLabel ? button(btnLabel, btnUrl) : ""}
${secondary?.url ? button(secondary.label, secondary.url, "ghost") : ""}
${highlightCards(highlights)}
${i.signature ? signatureBlock(i.signature, i.brand) : ""}
</td></tr>
${b.steps?.length ? stepsSection(b.steps) : ""}
<tr><td class="px" style="padding:22px 40px 28px;border-top:1px solid ${C.line};" align="center">
<p style="margin:0 0 6px;font-family:${FONT};font-size:13px;font-weight:700;color:${C.ink};">${esc(i.brand.company)}</p>
${contact ? `<p style="margin:0 0 6px;font-family:${FONT};font-size:12px;line-height:18px;color:${C.muted};">${contact}</p>` : ""}
${site ? `<p style="margin:0 0 6px;font-family:${FONT};font-size:12px;"><a href="${esc(site)}" style="color:${C.primary};text-decoration:none;">${esc(site.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</a></p>` : ""}
${i.footerNote ? `<p style="margin:10px 0 0;font-family:${FONT};font-size:12px;line-height:18px;color:${C.muted};">${esc(i.footerNote)}</p>` : ""}
${unsub ? `<p style="margin:10px 0 0;font-family:${FONT};font-size:12px;color:${C.muted};">Not interested? <a href="${esc(unsub)}" style="color:${C.muted};text-decoration:underline;">Unsubscribe</a></p>` : ""}
</td></tr>
</table></td></tr></table>
${safeUrl(i.pixelUrl) ? `<img src="${esc(safeUrl(i.pixelUrl)!)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;opacity:0;">` : ""}
</body></html>`;

  const text = [
    heading, preheader, "",
    code ? `Your verification code: ${code}\n` : "",
    plain(body), "",
    details.length ? details.map(([k, val]) => `${k}: ${val}`).join("\n") + "\n" : "",
    btnUrl && btnLabel ? `${btnLabel}: ${btnUrl}\n` : "",
    secondary?.url ? `${secondary.label}: ${secondary.url}\n` : "",
    highlights.length ? highlights.map((h) => `- ${h.title}${h.text ? `: ${h.text}` : ""}`).join("\n") + "\n" : "",
    b.steps?.length ? b.steps.map((s, n) => `${s.done ? "[x]" : "[ ]"} ${n + 1}. ${s.title}`).join("\n") + "\n" : "",
    i.signature ? `${i.signature.name}${i.signature.title ? `, ${i.signature.title}` : ""}\n` : "",
    "--", i.brand.company, contact.replace(/&middot;/g, "·").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">"),
    i.footerNote ?? "",
    unsub ? `Unsubscribe: ${unsub}` : "",
  ].filter((l, n, a) => !(l === "" && a[n - 1] === "")).join("\n").replace(/\n{3,}/g, "\n\n").trim();

  return { subject, html, text };
}

// ---------- built-in catalogue ----------
const ONBOARDING_STEPS = (current: number): StepItem[] => [
  { title: "Verify your email", text: "Enter the code from this email so we know it reaches you." },
  { title: "Choose your password", text: "Pick a password of at least 10 characters." },
  { title: "Approval", text: "A manager confirms your account. We email you as soon as it is done." },
  { title: "Sign in and get started", text: "Your tasks, mailbox and My Space are ready for you." },
].map((s, i) => ({ ...s, done: i < current, current: i === current }));

export const SYSTEM_TEMPLATES: TemplateDef[] = [
  {
    key: "discovery_invite", name: "Discovery call: invite", audience: "Leads",
    description: "Sent automatically to a website lead, inviting them to book a free 15 or 30 minute discovery call. Signed by the host set in Settings > Discovery calls.",
    variables: { first_name: "Emma", lead_company: "Bloom Skincare", topic: "social media growth", host_name: "Sarah Khan", host_first_name: "Sarah", company_name: "Hifi Marketing and Technologies", link: "https://hifimarketing.co/site/book/sample" },
    buttonUrlVar: "link",
    defaults: {
      subject: "{{first_name}}, let's find a few minutes to talk about growing {{lead_company}}",
      preheader: "Pick a quick 15 minute intro or a full 30 minute call, at a time that suits you.",
      heading: "Let's talk about growing {{lead_company}}",
      body: "Hi {{first_name}},\n\nThank you for reaching out about **{{topic}}**. We'd like to understand where {{lead_company}} is today and where you want it to go.\n\nOn a short discovery call we will:\n- Show you how we have built and scaled brands like yours, with real results\n- Look at your brand together and point out the quickest wins\n- Suggest a clear plan, with no obligation\n\nShort on time? Choose a quick 15 minute intro or a full 30 minute call. Times are shown in your own time zone.",
      buttonLabel: "Book my free call",
    },
  },
  {
    key: "discovery_nudge", name: "Discovery call: reminder to book", audience: "Leads",
    description: "Sent a few days after the invite (Settings > Discovery calls) when the lead has not booked or replied. Stops once they book, reply, unsubscribe or are won or lost.",
    variables: { first_name: "Emma", lead_company: "Bloom Skincare", host_name: "Sarah Khan", host_first_name: "Sarah", company_name: "Hifi Marketing and Technologies", link: "https://hifimarketing.co/site/book/sample" },
    buttonUrlVar: "link",
    defaults: {
      subject: "Still keen to grow {{lead_company}}, {{first_name}}?",
      preheader: "15 minutes is enough to see if we can help.",
      heading: "15 minutes is all it takes",
      body: "Hi {{first_name}},\n\nI know your diary is full, so we've kept it simple: pick a 15 minute intro and we'll show you what we would do first for {{lead_company}}.\n\nIf now is not the right time, just reply and let me know.",
      buttonLabel: "Pick a time",
    },
  },
  {
    key: "discovery_booked", name: "Discovery call: booking confirmed", audience: "Leads",
    description: "Sent when a lead books, reschedules a discovery call. The calendar invite is attached.",
    variables: { first_name: "Emma", host_name: "Sarah Khan", when: "Mon 14 Dec 2026, 9:00 AM (London)", duration: "30 minutes", company_name: "Hifi Marketing and Technologies", link: "https://hifimarketing.co/join/sample", manage_link: "https://hifimarketing.co/site/book/sample" },
    blocks: { label: "Discovery call", details: [["When", "{{when}}"], ["Length", "{{duration}}"], ["With", "{{host_name}}"], ["Where", "Online video call (button below)"]], secondary: { label: "Change or cancel", url: "{{manage_link}}" } },
    buttonUrlVar: "link",
    defaults: {
      subject: "Confirmed: your discovery call on {{when}}",
      preheader: "The calendar invite is attached. Join from the button at the time of the call.",
      heading: "You're booked, {{first_name}}",
      body: "Thank you for booking a call with us. The calendar invite is attached, and we'll remind you a day before and an hour before.\n\nAt the time of the call, open the link below in your browser. There is nothing to install.",
      buttonLabel: "Join the call",
    },
  },
  {
    key: "discovery_reminder", name: "Discovery call: reminder", audience: "Leads",
    description: "Sent 24 hours and 1 hour before a booked discovery call.",
    variables: { first_name: "Emma", host_name: "Sarah Khan", when: "Mon 14 Dec 2026, 9:00 AM (London)", starts_in: "in 1 hour", duration: "30 minutes", company_name: "Hifi Marketing and Technologies", link: "https://hifimarketing.co/join/sample", manage_link: "https://hifimarketing.co/site/book/sample" },
    blocks: { label: "Discovery call", details: [["When", "{{when}}"], ["Length", "{{duration}}"], ["With", "{{host_name}}"]], secondary: { label: "Change or cancel", url: "{{manage_link}}" } },
    buttonUrlVar: "link",
    defaults: {
      subject: "Reminder: your call with {{host_name}} {{starts_in}}",
      preheader: "Join from your browser, nothing to install.",
      heading: "See you {{starts_in}}, {{first_name}}",
      body: "This is a quick reminder of your discovery call. Open the link below at the time of the call.",
      buttonLabel: "Join the call",
    },
  },
  {
    key: "discovery_booked_staff", name: "Discovery call: booked (to staff)", audience: "Staff",
    description: "Sent to the staff member who takes the call when a lead books, reschedules or cancels. The calendar invite is attached for bookings.",
    variables: { first_name: "Shagufta", lead_name: "Emma Clarke", lead_company: "Bloom Skincare", event: "booked a discovery call", when: "Mon 14 Dec 2026, 2:00 PM (PKT)", duration: "30 minutes", note: "We launched in March and want more Instagram sales.", company_name: "Hifi Marketing and Technologies", link: "https://hifimarketing.co/leads/sample" },
    blocks: { label: "Discovery call", details: [["Lead", "{{lead_name}}, {{lead_company}}"], ["When", "{{when}}"], ["Length", "{{duration}}"], ["Their note", "{{note}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "{{lead_name}} {{event}}: {{when}}",
      preheader: "Open the lead to prepare for the call.",
      heading: "{{lead_name}} {{event}}",
      body: "Hi {{first_name}},\n\nThe call is on your Hifi One calendar and in Meetings. Open the lead to see what they asked about before you join.",
      buttonLabel: "Open the lead",
    },
  },
  {
    key: "partner_inquiry_reply", name: "Partner Stack: question received", audience: "Partners",
    description: "Sent automatically when someone asks a question on the Hifi Partner Stack page.",
    variables: { first_name: "Sara", company_name: "Hifi Marketing and Technologies", message: "How do payouts work for resellers?" },
    blocks: { label: "Hifi Partner Stack", details: [["Your question", "{{message}}"]] },
    defaults: {
      subject: "We received your question | Hifi Partner Stack",
      preheader: "A member of the partner team will reply soon.",
      heading: "Thanks for getting in touch, {{first_name}}",
      body: "We received your question about Hifi Partner Stack. A member of our partner team will reply by email, usually within one working day.",
      buttonLabel: null,
    },
  },
  {
    key: "partner_application_received", name: "Partner Stack: application received", audience: "Partners",
    description: "Sent automatically when someone applies to become a partner.",
    variables: { first_name: "Sara", company_name: "Hifi Marketing and Technologies", type: "Reseller Partner", solutions: "Agentify ERP, Pharmivo" },
    blocks: { label: "Hifi Partner Stack", progress: { percent: 25, caption: "Application received" }, details: [["Applying as", "{{type}}"], ["Solutions", "{{solutions}}"]] },
    defaults: {
      subject: "We received your application | Hifi Partner Stack",
      preheader: "Our team will review it and email you the decision.",
      heading: "Your application is in, {{first_name}}",
      body: "Thank you for applying to Hifi Partner Stack. Our partner team reviews every application and will email you the decision, usually within three working days.",
      buttonLabel: null,
    },
  },
  {
    key: "partner_approved", name: "Partner Stack: approved", audience: "Partners",
    description: "Sent when a partner application is approved. The button lets them choose a password and sign in.",
    variables: { first_name: "Sara", company_name: "Hifi Marketing and Technologies", partner_id: "HPS-0001", type: "Reseller Partner", rate: "30%", duration: "Lifetime (as long as the client keeps paying)", solutions: "Agentify ERP, Pharmivo", link: "https://hifimarketing.co/reset/sample", referral_code: "HP-7K3MQ9XD" },
    blocks: { label: "Hifi Partner Stack", progress: { percent: 100, caption: "Approved" }, details: [["Partner ID", "{{partner_id}}"], ["Partner type", "{{type}}"], ["Commission", "{{rate}}"], ["Duration", "{{duration}}"], ["Solutions", "{{solutions}}"], ["Your referral code", "{{referral_code}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Welcome to Hifi Partner Stack, {{first_name}}",
      preheader: "You are approved. Set your password and sign in.",
      heading: "You're approved, {{first_name}}!",
      body: "Congratulations, your application to Hifi Partner Stack is approved. Choose your password to sign in to your partner portal. The link works for 3 days.\n\nYour certificates arrive in separate emails, with the PDF attached.",
      buttonLabel: "Set my password and sign in",
    },
  },
  {
    key: "partner_application_rejected", name: "Partner Stack: not approved", audience: "Partners",
    description: "Sent when a partner application is not approved.",
    variables: { first_name: "Sara", company_name: "Hifi Marketing and Technologies", note: "We are not onboarding new partners in your city right now." },
    blocks: { label: "Hifi Partner Stack", details: [["Note from the team", "{{note}}"]] },
    defaults: {
      subject: "Your Hifi Partner Stack application",
      preheader: "An update about your application.",
      heading: "An update on your application",
      body: "Hi {{first_name}},\n\nThank you for your interest in Hifi Partner Stack. We are not able to approve your application at this time. You are welcome to apply again later, or reply to this email with any questions.",
      buttonLabel: null,
    },
  },
  {
    key: "partner_certificate", name: "Partner Stack: certificate issued", audience: "Partners",
    description: "Sent with the certificate PDF attached whenever a training or certificate of authorisation is issued, or a certificate of authorisation renewed.",
    variables: { first_name: "Sara", company_name: "Hifi Marketing and Technologies", solution: "Agentify ERP", certificate: "certificate of authorisation", certificate_id: "HPS-7K3M-Q9XD-2F", issued: "14 Nov 2026", expires: "14 Dec 2026", link: "https://hifimarketing.co/partners/verify/HPS-7K3M-Q9XD-2F" },
    blocks: { label: "Hifi Partner Stack", details: [["Certificate", "{{certificate}}"], ["Solution", "{{solution}}"], ["Certificate ID", "{{certificate_id}}"], ["Issued", "{{issued}}"], ["Valid until", "{{expires}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Your {{solution}} {{certificate}} | Hifi Partner Stack",
      preheader: "Your certificate is attached.",
      heading: "Your {{certificate}} for {{solution}}",
      body: "Hi {{first_name}},\n\nYour Hifi Partner Stack {{certificate}} for {{solution}} is attached as a PDF. Anyone can check it is genuine with the button below, or by scanning the QR code on the certificate.",
      buttonLabel: "Verify this certificate",
    },
  },
  {
    key: "partner_certificate_reminder", name: "Partner Stack: certificate expiring", audience: "Partners",
    description: "Sent 30, 7 and 1 day before a certificate of authorisation expires (the days are set in Partner Stack settings). Tells Academy partners to take the refresher test.",
    variables: { first_name: "Sara", company_name: "Hifi Marketing and Technologies", solution: "Agentify ERP", certificate_id: "HPS-7K3M-Q9XD-2F", expires: "14 Dec 2026", days_left: "7", link: "https://hifimarketing.co/partner", how_to_renew: "Take the short refresher test in your Partner Academy to renew it. It keeps the same certificate ID." },
    blocks: { label: "Hifi Partner Stack", details: [["Solution", "{{solution}}"], ["Certificate ID", "{{certificate_id}}"], ["Expires", "{{expires}}"], ["Days left", "{{days_left}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Your {{solution}} certificate expires in {{days_left}} day(s) | Hifi Partner Stack",
      preheader: "Renew it so you stay authorised to sell.",
      heading: "Your certificate is about to expire",
      body: "Hi {{first_name}},\n\nYour {{solution}} certificate of authorisation expires on {{expires}}. {{how_to_renew}}",
      buttonLabel: "Renew my certificate",
    },
  },
  {
    key: "partner_refresher_requested", name: "Partner Stack: refresher test requested", audience: "Partners",
    description: "Sent when the partner team asks everyone certified for a Solution to take the refresher test early, after a big change to it.",
    variables: { first_name: "Sara", company_name: "Hifi Marketing and Technologies", solution: "Agentify ERP", certificate_id: "HPS-7K3M-Q9XD-2F", link: "https://hifimarketing.co/partner/academy" },
    blocks: { label: "Hifi Partner Stack", details: [["Solution", "{{solution}}"], ["Certificate ID", "{{certificate_id}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "{{solution}} has changed: please take the refresher test | Hifi Partner Stack",
      preheader: "A short test keeps your certificate of authorisation up to date.",
      heading: "{{solution}} has changed",
      body: "Hi {{first_name}},\n\nWe have made important changes to {{solution}}. Please watch the new lessons in your Partner Academy, then take the short refresher test. Passing it renews your certificate of authorisation for another year and keeps the same certificate ID.",
      buttonLabel: "Take the refresher test",
    },
  },
  {
    key: "partner_identity_result", name: "Partner Stack: identity check result", audience: "Partners",
    description: "Sent when the partner team verifies or rejects a partner's identity details. A rejection includes the reason so the partner can correct it.",
    variables: { first_name: "Sara", company_name: "Hifi Marketing and Technologies", result: "verified", note: "Your identity is verified. You can now receive payouts.", link: "https://hifimarketing.co/partner/details" },
    blocks: { label: "Hifi Partner Stack", details: [["Identity check", "{{result}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Your identity check: {{result}} | Hifi Partner Stack",
      preheader: "The result of your partner identity check.",
      heading: "Identity check {{result}}",
      body: "Hi {{first_name}},\n\n{{note}}",
      buttonLabel: "Open my details",
    },
  },
  {
    key: "partner_identity_recheck", name: "Partner Stack: yearly identity re-check", audience: "Partners",
    description: "Sent 30 days before a partner's yearly identity re-check is due, asking them to confirm or update their details.",
    variables: { first_name: "Sara", company_name: "Hifi Marketing and Technologies", due_date: "16 November 2027", link: "https://hifimarketing.co/partner/details" },
    blocks: { label: "Hifi Partner Stack", details: [["Re-check due", "{{due_date}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Please confirm your partner details by {{due_date}} | Hifi Partner Stack",
      preheader: "A yearly check keeps your payouts running.",
      heading: "Time for your yearly identity check",
      body: "Hi {{first_name}},\n\nOnce a year we ask every partner to confirm their identity details. Please open your details, check that your name, ID and address are still correct, and upload a fresh copy of your ID if it has changed. Payouts continue without a break when this is done by {{due_date}}.",
      buttonLabel: "Confirm my details",
    },
  },
  {
    key: "partner_payout_added", name: "Partner Stack: payout account added (security alert)", audience: "Partners",
    description: "Sent to the partner whenever a payout account is added to their profile, so they notice at once if it was not them. The account can be used only after a 48-hour hold.",
    variables: { first_name: "Sara", company_name: "Hifi Marketing and Technologies", method: "JazzCash", account: "4321", usable_from: "18 November 2026", link: "https://hifimarketing.co/partner/details" },
    blocks: { label: "Hifi Partner Stack", details: [["Method", "{{method}}"], ["Account ending", "{{account}}"], ["Can be used from", "{{usable_from}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "A payout account was added to your partner profile | Hifi Partner Stack",
      preheader: "If this was not you, tell us straight away.",
      heading: "New payout account added",
      body: "Hi {{first_name}},\n\nA {{method}} payout account ending {{account}} was added to your Hifi Partner Stack profile. For your safety it can be used for payouts only from {{usable_from}}.\n\nIf you did not add it, reply to this email or call us straight away so we can stop it.",
      buttonLabel: "Review my payout accounts",
    },
  },
  {
    key: "partner_counts_due", name: "Partner Stack: monthly counts due", audience: "Partners",
    description: "Sent on the 1st of each month to resellers, asking for last month's student (or other unit) count for each school.",
    variables: { first_name: "Imran", company_name: "Hifi Marketing and Technologies", month: "November 2026", billing_day: "5", link: "https://hifimarketing.co/partner/schools" },
    blocks: { label: "Hifi Partner Stack", details: [["Month", "{{month}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Please enter your student counts for {{month}} | Hifi Partner Stack",
      preheader: "Billing for the month is made from these counts.",
      heading: "Student counts for {{month}}",
      body: "Hi {{first_name}},\n\nPlease enter the number of students at each of your schools for {{month}}. Billing for the month is made from these counts on the {{billing_day}}th, after Hifi confirms them.",
      buttonLabel: "Enter counts",
    },
  },
  {
    key: "partner_invoice_overdue", name: "Partner Stack: reseller invoice overdue", audience: "Partners",
    description: "Sent once to a reseller when a Hifi invoice is 7 days past its due date, before access for their schools is paused.",
    variables: { first_name: "Imran", company_name: "Hifi Marketing and Technologies", invoice: "INV-000123", amount: "2000.00 PKR", days: "7", pause_days: "15", link: "https://hifimarketing.co/partner/invoices" },
    blocks: { label: "Hifi Partner Stack", details: [["Invoice", "{{invoice}}"], ["Amount due", "{{amount}}"], ["Days late", "{{days}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Invoice {{invoice}} is overdue | Hifi Partner Stack",
      preheader: "Please pay to keep your schools running.",
      heading: "Invoice {{invoice}} is {{days}} days late",
      body: "Hi {{first_name}},\n\nInvoice {{invoice}} for {{amount}} is {{days}} days past its due date. Please pay it to Hifi's account shown on the invoice and tell us with \"I've paid\" in your portal. If it is still unpaid {{pause_days}} days after the due date, access for your schools may be paused.",
      buttonLabel: "View invoice",
    },
  },
  {
    key: "partner_email_changed", name: "Partner Stack: sign-in email changed", audience: "Partners",
    description: "Sent to both the old and the new address when staff change a partner's email, which is also their sign-in email.",
    variables: { first_name: "Imran", company_name: "Hifi Marketing and Technologies", old_email: "old@example.com", new_email: "new@example.com", link: "https://hifimarketing.co/login?for=partner" },
    blocks: { label: "Hifi Partner Stack", details: [["Old email", "{{old_email}}"], ["New email", "{{new_email}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Your Hifi Partner Stack sign-in email was changed",
      preheader: "From now on you sign in with {{new_email}}.",
      heading: "Your sign-in email changed",
      body: "Hi {{first_name}},\n\nThe Hifi partner team changed the email on your partner account from {{old_email}} to {{new_email}}. From now on you sign in with {{new_email}}; your password stays the same.\n\nIf you did not ask for this, reply to this email or contact your partner manager straight away.",
      buttonLabel: "Sign in",
    },
  },
  {
    key: "partner_payment_result", name: "Partner Stack: payment confirmed or not found", audience: "Partners",
    description: "Sent when Finance confirms a payment a partner reported with \"I've paid\", or cannot match it yet (with the reason).",
    variables: { first_name: "Imran", company_name: "Hifi Marketing and Technologies", result: "received", invoice: "INV-000123", amount: "2000.00 PKR", note: "Thank you. We received your payment.", link: "https://hifimarketing.co/partner/invoices" },
    blocks: { label: "Hifi Partner Stack", details: [["Invoice", "{{invoice}}"], ["Amount", "{{amount}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Your payment for {{invoice}}: {{result}} | Hifi Partner Stack",
      preheader: "The result of the payment you reported.",
      heading: "Payment {{result}}",
      body: "Hi {{first_name}},\n\n{{note}}",
      buttonLabel: "Open my invoices",
    },
  },
  {
    key: "partner_academy_weekly", name: "Partner Stack: weekly Academy summary", audience: "Staff",
    description: "Sent every Monday to everyone who manages partners: training, tests and renewals in the last 7 days, and what is coming up.",
    variables: { first_name: "Bilal", company_name: "Hifi Marketing and Technologies", training: "4", final_tests: "3 passed of 5", refreshers: "2 passed of 2", expiring: "6", expired: "1", short: "Campusly", link: "https://hifimarketing.co/partner-stack/academy" },
    blocks: { label: "Partner Academy", details: [["Training certificates issued", "{{training}}"], ["Final tests", "{{final_tests}}"], ["Refresher tests", "{{refreshers}}"], ["Certificates expiring in 30 days", "{{expiring}}"], ["Expired this week, not renewed", "{{expired}}"], ["Tests short of questions", "{{short}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Partner Academy: your week | Hifi Partner Stack",
      preheader: "Training, tests and renewals in the last 7 days.",
      heading: "Your week in the Partner Academy",
      body: "Hi {{first_name}},\n\nHere is what happened in the Partner Academy in the last 7 days, and how many certificates of authorisation are due for renewal soon.",
      buttonLabel: "Open the Academy",
    },
  },
  {
    key: "onboarding_code", name: "Onboarding: verification code", audience: "Staff",
    description: "Sent to a new staff member when their account is created. The code proves the email is theirs; the button opens the page where they enter it and choose a password.",
    variables: { first_name: "Ayesha", name: "Ayesha Malik", code: "482913", company_name: "Hifi Marketing and Technologies", link: "https://hifimarketing.co/onboarding/sample", code_hours: "24", requested_by: "Asad B Zaman" },
    blocks: { label: "Welcome aboard", code: "code", progress: { percent: 25, caption: "Step 1 of 4" }, steps: ONBOARDING_STEPS(0) },
    buttonUrlVar: "link",
    defaults: {
      subject: "{{code}} is your {{company_name}} verification code",
      preheader: "Confirm your email to finish setting up your account.",
      heading: "Welcome to the team, {{first_name}}!",
      body: "{{requested_by}} has created your {{company_name}} account. To finish setting it up, confirm your email with the code above.\n\nThe code works for {{code_hours}} hours. Never share it with anyone: our team will never ask you for it.",
      buttonLabel: "Verify and set up my account",
    },
  },
  {
    key: "onboarding_approval_request", name: "Onboarding: approval request", audience: "Staff",
    description: "Sent to everyone who can approve new staff, once the person has verified their email (or straight away when they have no email).",
    variables: { approver_first_name: "Asad", name: "Ayesha Malik", email: "ayesha@example.com", roles: "Sales Agent", department: "Sales", designation: "Business Developer", requested_by: "HR Coordinator", verified: "Email verified with a code", link: "https://hifimarketing.co/hr/onboarding", company_name: "Hifi Marketing and Technologies" },
    blocks: { label: "Approval needed", details: [["New team member", "{{name}}"], ["Email", "{{email}}"], ["Role", "{{roles}}"], ["Department", "{{department}}"], ["Designation", "{{designation}}"], ["Added by", "{{requested_by}}"], ["Verification", "{{verified}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Approve {{name}}'s account",
      preheader: "A new team member is waiting for your approval before they can sign in.",
      heading: "{{name}} is ready for approval",
      body: "Hi {{approver_first_name}},\n\nA new staff account is waiting for you. They cannot sign in until someone approves it. Check the details below, then approve or reject the account.",
      buttonLabel: "Review and approve",
    },
  },
  {
    key: "onboarding_approved", name: "Onboarding: welcome (approved)", audience: "Staff",
    description: "Sent to the new staff member when their account is approved.",
    variables: { first_name: "Ayesha", company_name: "Hifi Marketing and Technologies", link: "https://hifimarketing.co/login", approved_by: "Asad B Zaman", login: "ayesha@example.com" },
    blocks: { label: "You're in", progress: { percent: 100, caption: "Onboarding complete" } },
    buttonUrlVar: "link",
    defaults: {
      subject: "You're all set, {{first_name}}. Welcome to {{company_name}}",
      preheader: "Your account is approved. Sign in and get started.",
      heading: "You're all set, {{first_name}}!",
      body: "Good news: {{approved_by}} approved your account. You can now sign in with **{{login}}** and the password you chose.\n\nHere is what is waiting for you inside:",
      buttonLabel: "Sign in to Hifi One",
      highlights: "Your tasks | Everything assigned to you, with due dates and reminders\nYour mailbox | Read and send company email from one place\nMy Space | Attendance, leave, payslips and your profile",
    },
  },
  {
    key: "onboarding_rejected", name: "Onboarding: not approved", audience: "Staff",
    description: "Sent to the person when an approver rejects the account.",
    variables: { first_name: "Ayesha", company_name: "Hifi Marketing and Technologies", note: "We will contact you about the start date." },
    blocks: { label: "Account update", details: [["Note from the team", "{{note}}"]] },
    defaults: {
      subject: "Your {{company_name}} account",
      preheader: "An update about your account request.",
      heading: "Your account was not activated",
      body: "Hi {{first_name}},\n\nThe account that was set up for you at {{company_name}} has not been approved. If you think this is a mistake, please contact the person who added you or reply to this email.",
      buttonLabel: null,
    },
  },
  {
    key: "task_assigned", name: "Task assigned", audience: "Staff",
    description: "Sent to the person a task is assigned to, alongside the in-app notification.",
    variables: { first_name: "Bilal", task_title: "Call back Acme about the Q3 proposal", project: "Acme Retainer", priority: "High", due_date: "2026-11-05", assigned_by: "Sara Khan", description: "They asked for pricing on the video package.", reply_note: "You can reply to this email: your reply is added to the task as a comment.", link: "https://hifimarketing.co/projects/sample", company_name: "Hifi Marketing and Technologies" },
    blocks: { label: "New task", details: [["Task", "{{task_title}}"], ["Project", "{{project}}"], ["Priority", "{{priority}}"], ["Due", "{{due_date}}"], ["Assigned by", "{{assigned_by}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "New task: {{task_title}}",
      preheader: "{{assigned_by}} assigned you a task in {{project}}.",
      heading: "You have a new task",
      body: "Hi {{first_name}},\n\n{{assigned_by}} assigned a task to you. {{description}}\n\n{{reply_note}}",
      buttonLabel: "Open the task",
    },
  },
  {
    key: "task_issue", name: "Issue reported on a task", audience: "Staff",
    description: "Sent to the project manager and the owners when someone reports a problem inside a task.",
    variables: { first_name: "Sara", reporter: "Bilal Ahmed", task_title: "Design the launch post", project: "Acme Retainer", issue: "The client has not sent the logo files yet, so I cannot finish the design.", link: "https://hifimarketing.co/projects/sample", company_name: "Hifi Marketing and Technologies" },
    blocks: { label: "Task issue", details: [["Task", "{{task_title}}"], ["Project", "{{project}}"], ["Reported by", "{{reporter}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Issue on {{task_title}}",
      preheader: "{{reporter}}: {{issue}}",
      heading: "A problem was reported on a task",
      body: "Hi {{first_name}},\n\n{{reporter}} reported a problem while working on this task:\n\n{{issue}}\n\nOpen the task to answer it. The issue stays open until the project manager resolves it.",
      buttonLabel: "Open the task",
    },
  },
  {
    key: "task_review_waiting", name: "Work waiting for review too long", audience: "Staff",
    description: "Sent to the owners, HR and the project manager when work sent for review has waited longer than the review response time in Working calendar.",
    variables: { first_name: "Asad", sender: "Bilal Ahmed", manager: "Sara Khan", task_title: "Design the launch post", project: "Acme Retainer", waited: "7 m", limit: "5 minutes", link: "https://hifimarketing.co/projects/sample", company_name: "Hifi Marketing and Technologies" },
    blocks: { label: "Waiting for review", details: [["Task", "{{task_title}}"], ["Project", "{{project}}"], ["Sent by", "{{sender}}"], ["Project manager", "{{manager}}"], ["Waiting", "{{waited}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Waiting {{waited}} for review: {{task_title}}",
      preheader: "{{manager}} has not answered within {{limit}}.",
      heading: "Work is waiting for its project manager",
      body: "Hi {{first_name}},\n\n{{sender}} sent this task for review and {{manager}} has not approved it or asked for a revision within {{limit}} of office time.",
      buttonLabel: "Open the task",
    },
  },
  {
    key: "owner_daily_report", name: "Daily staff report to owners", audience: "Staff",
    description: "Sent fifteen minutes after the office closes to everyone with the Executive dashboard: attendance, tasks, open issues and reviews, and missing daily reports for the day.",
    variables: { first_name: "Asad", date: "Monday 23 November", present: "11 of 12", late: "1: Bilal Ahmed (09:41, 26 min)", absent: "1: Hina Shah", leave: "Nobody", out: "Sara Khan (Site or client visit, Blue Area)", tasks_done: "14 tasks", tasks_late: "None", issues: "None open", reviews: "None waiting", reports: "10 sent; missing: Bilal Ahmed and Hina Shah", link: "https://hifimarketing.co/hr/attendance/report?date=2026-11-23", company_name: "Hifi Marketing and Technologies" },
    blocks: { label: "Today at the office", details: [["Present", "{{present}}"], ["Late", "{{late}}"], ["Absent", "{{absent}}"], ["On leave", "{{leave}}"], ["Out for work", "{{out}}"], ["Tasks finished", "{{tasks_done}}"], ["Tasks late", "{{tasks_late}}"], ["Issues", "{{issues}}"], ["Reviews", "{{reviews}}"], ["Daily reports", "{{reports}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Staff today, {{date}}: {{present}} present",
      preheader: "Late: {{late}}. Absent: {{absent}}.",
      heading: "Your team today",
      body: "Hi {{first_name}},\n\nHere is {{date}} at a glance. The attendance report has the detail, with PDF and Excel downloads.",
      buttonLabel: "Open the attendance report",
    },
  },
  {
    key: "solution_commissions_due", name: "Solution commissions due tomorrow", audience: "Staff",
    description: "Sent the day before BDE and Deployment Agent commissions fall due to everyone who approves commissions: who is due what, and how many lines still need approval.",
    variables: { first_name: "Asad", date: "Tuesday 5 January", lines: "4", waiting: "3", people: "Rabia: PKR 7,500.00 (2 lines); Hadia Ejaz: PKR 3,750.00 (2 lines)", link: "https://hifimarketing.co/finance/commissions", company_name: "Hifi Marketing and Technologies" },
    blocks: { label: "Due tomorrow", details: [["Pay day", "{{date}}"], ["Lines", "{{lines}}"], ["Waiting for approval", "{{waiting}}"], ["Who", "{{people}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Solution commissions due {{date}}: {{lines}} lines",
      preheader: "{{people}}",
      heading: "BDE and Deployment Agent commissions are due tomorrow",
      body: "Hi {{first_name}},\n\nThese commissions fall due on {{date}}, now that the Clients' refund window has closed. Approve them and pay them on the day, by hand or with payroll.",
      buttonLabel: "Open commissions",
    },
  },
  {
    key: "task_mention", name: "Mentioned on a task", audience: "Staff",
    description: "Sent when a colleague @mentions someone in a task comment. Replying to it adds a comment to the task (when receiving mail is set up).",
    variables: { first_name: "Bilal", author: "Sara Khan", task_title: "Design the launch post", project: "Acme Retainer", comment: "@Bilal can you check the copy before 4 PM?", reply_note: "You can reply to this email: your reply is added to the task as a comment.", link: "https://hifimarketing.co/projects/sample", company_name: "Hifi Marketing and Technologies" },
    blocks: { label: "Mention", details: [["Task", "{{task_title}}"], ["Project", "{{project}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "{{author}} mentioned you on {{task_title}}",
      preheader: "{{comment}}",
      heading: "You were mentioned on a task",
      body: "Hi {{first_name}},\n\n{{author}} wrote:\n\n{{comment}}\n\n{{reply_note}}",
      buttonLabel: "Open the task",
    },
  },
  {
    key: "task_shared_comment", name: "Message on a shared task", audience: "Clients",
    description: "Sent to the client's portal users when the team shares a task comment with them. Replying to it adds their answer to the task (when receiving mail is set up).",
    variables: { first_name: "Omar", author: "Sara Khan", task_title: "Approve the launch post", project: "Acme Retainer", comment: "The final design is attached in the portal. Does the headline work for you?", reply_note: "You can reply to this email: your reply is added to the task as a comment.", link: "https://hifimarketing.co/portal/projects/sample", company_name: "Hifi Marketing and Technologies" },
    blocks: { label: "New message", details: [["Task", "{{task_title}}"], ["Project", "{{project}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "New message on {{task_title}}",
      preheader: "{{author}} from {{company_name}} wrote on {{task_title}}.",
      heading: "A new message about your project",
      body: "Hi {{first_name}},\n\n{{author}} wrote:\n\n{{comment}}\n\n{{reply_note}}",
      buttonLabel: "Open in your portal",
    },
  },
  {
    key: "lead_assigned", name: "Lead assigned", audience: "Staff",
    description: "Sent to a salesperson when a lead is assigned to them (by a colleague or by a website form's assignment rule).",
    variables: { first_name: "Bilal", lead_name: "Omar Siddiqui", lead_company: "Acme Traders", lead_email: "omar@acme.example", lead_phone: "+923001234567", source: "Website: Contact form", link: "https://hifimarketing.co/leads/sample", company_name: "Hifi Marketing and Technologies" },
    blocks: { label: "New lead", details: [["Lead", "{{lead_name}}"], ["Company", "{{lead_company}}"], ["Email", "{{lead_email}}"], ["Phone", "{{lead_phone}}"], ["Source", "{{source}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "New lead for you: {{lead_name}}",
      preheader: "A new lead is waiting for your first call.",
      heading: "A new lead is yours",
      body: "Hi {{first_name}},\n\n**{{lead_name}}** has been assigned to you. Leads contacted within the first hour are far more likely to convert, so reach out soon.",
      buttonLabel: "Open the lead",
    },
  },
  {
    key: "password_reset", name: "Password reset", audience: "Staff",
    description: "Sent when someone asks for a new password from the sign-in page.",
    variables: { first_name: "Ayesha", link: "https://hifimarketing.co/reset/sample", company_name: "Hifi Marketing and Technologies" },
    blocks: { label: "Account security" },
    buttonUrlVar: "link",
    defaults: {
      subject: "Reset your Hifi One password",
      preheader: "The link works for one hour.",
      heading: "Reset your password",
      body: "Hi {{first_name}},\n\nSomeone asked to reset the Hifi One password for this address. Choose a new one with the button below. The link works for one hour.\n\nIf it was not you, ignore this email: your password stays the same.",
      buttonLabel: "Choose a new password",
    },
  },
  {
    key: "invoice_sent", name: "Invoice email", audience: "Clients",
    description: "The message that carries an invoice PDF to a client.",
    variables: { client_name: "Acme Traders", number: "INV-0042", amount: "USD 1,250.00", due_date: "2026-11-15", balance: "", company_name: "Hifi Marketing and Technologies", portal_link: "https://hifimarketing.co/portal" },
    blocks: { label: "Billing", details: [["Invoice", "{{number}}"], ["Amount", "{{amount}}"], ["Due date", "{{due_date}}"], ["Balance outstanding", "{{balance}}"]] },
    buttonUrlVar: "portal_link",
    defaults: {
      subject: "Invoice {{number}} from {{company_name}}",
      preheader: "Your invoice is attached as a PDF.",
      heading: "Your invoice is ready",
      body: "Dear {{client_name}},\n\nPlease find invoice {{number}} attached. Payment details are on the invoice. If you have any questions, just reply to this email.",
      buttonLabel: "View in your client portal",
    },
  },
  {
    key: "quote_sent", name: "Quotation email", audience: "Clients",
    description: "The message that carries a quotation PDF to a client.",
    variables: { client_name: "Acme Traders", number: "Q-0017", amount: "USD 3,400.00", valid_until: "2026-11-30", company_name: "Hifi Marketing and Technologies", portal_link: "https://hifimarketing.co/portal" },
    blocks: { label: "Proposal", details: [["Quotation", "{{number}}"], ["Total", "{{amount}}"], ["Valid until", "{{valid_until}}"]] },
    buttonUrlVar: "portal_link",
    defaults: {
      subject: "Quotation {{number}} from {{company_name}}",
      preheader: "Your quotation is attached as a PDF.",
      heading: "Your quotation is ready",
      body: "Dear {{client_name}},\n\nThank you for your interest. Please find quotation {{number}} attached. You can accept it from your client portal or simply reply to this email.",
      buttonLabel: "Review in your client portal",
    },
  },
  {
    key: "client_weekly_review", name: "Weekly project review form", audience: "Clients",
    description: "Sent every Monday to each active service client: a link to rate last week's work. The answer shows in the client portal and on the client's Delivery tab.",
    variables: { client_name: "HB Elan", week: "9 to 15 Nov 2026", project_manager: "Naghma Riaz", link: "https://hifimarketing.co/review/sample", company_name: "Hifi Marketing and Technologies" },
    blocks: { label: "Your feedback", details: [["Week", "{{week}}"], ["Project manager", "{{project_manager}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "How did we do last week? ({{week}})",
      preheader: "Rate last week's work in under a minute.",
      heading: "How was last week?",
      body: "Dear {{client_name}},\n\nPlease take a minute to rate our work for the week of {{week}}. Your rating and comments go straight to {{project_manager}} and our management team, and you can see every review in your client portal.\n\nThe link works for 14 days and needs no password.",
      buttonLabel: "Rate last week",
    },
  },
  {
    key: "search_weekly_owner", name: "Search growth: weekly summary", audience: "Staff",
    description: "Sent every Monday at 9:00 to everyone who can see Search growth: last week's website leads by country and source, Clients won from search, Google and Bing clicks, top search terms and visits from AI answers.",
    variables: { first_name: "Asad", company_name: "Hifi Marketing and Technologies", week: "2026-12-07 to 2026-12-13", leads: "6 (+50% on the week before)", leads_count: "6", leads_us: "2", leads_uk: "3", leads_sources: "Google 3, ChatGPT 1, Direct 2", won: "1, invoiced USD 599", search_clicks: "84 (+20% on the week before)", top_terms: "web design agency uk; affordable website design", ai_visits: "ChatGPT 12, Perplexity 3", link: "https://hifimarketing.co/sales/search" },
    blocks: { label: "Search growth last week", details: [["Week", "{{week}}"], ["Website leads", "{{leads}}"], ["From the USA", "{{leads_us}}"], ["From the UK", "{{leads_uk}}"], ["Where they came from", "{{leads_sources}}"], ["Won from search", "{{won}}"], ["Search clicks (Google and Bing)", "{{search_clicks}}"], ["Top search terms", "{{top_terms}}"], ["Visits from AI answers", "{{ai_visits}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Website leads last week: {{leads_count}} (USA {{leads_us}}, UK {{leads_uk}})",
      preheader: "Leads, search clicks and AI answer visits for last week.",
      heading: "Search growth last week",
      body: "Hi {{first_name}},\n\nHere is how the website did last week: the leads it brought in and where they came from, Clients won from search, and how often people found us on Google, Bing and AI assistants. Search figures arrive two to three days late, so the last days of the week may still grow.",
      buttonLabel: "Open Search growth",
    },
  },
  {
    key: "project_weekly_owner", name: "Projects: weekly owner summary", audience: "Staff",
    description: "Sent every Monday at 9:00 to the owners (Executive dashboard and View all projects): how every active project stands and what moved last week, so nobody has to ask the team.",
    variables: { first_name: "Asad", company_name: "Hifi Marketing and Technologies", week: "9 to 15 Nov 2026", active: "12", at_risk_count: "1", at_risk: "HB Elan social (3 tasks overdue)", watch: "Food Ventures ads (No update for 15 days)", on_track: "9", finished: "47 tasks", overdue: "6 tasks", requests: "2 waiting", approvals: "3 waiting on clients", link: "https://hifimarketing.co/projects?status=ATTENTION" },
    blocks: { label: "Projects this week", details: [["Week", "{{week}}"], ["Active projects", "{{active}}"], ["At risk", "{{at_risk}}"], ["To watch", "{{watch}}"], ["On track", "{{on_track}}"], ["Finished last week", "{{finished}}"], ["Overdue now", "{{overdue}}"], ["Client requests", "{{requests}}"], ["Client approvals", "{{approvals}}"]] },
    buttonUrlVar: "link",
    defaults: {
      subject: "Your projects this week: {{at_risk_count}} at risk",
      preheader: "How every active project stands, and what moved last week.",
      heading: "Your projects this week",
      body: "Hi {{first_name}},\n\nHere is where every active project stands this Monday, and what the team finished last week. Projects at risk come first, each with the reason.",
      buttonLabel: "Open projects that need attention",
    },
  },
  {
    key: "project_weekly_client", name: "Projects: weekly client update", audience: "Clients",
    description: "Sent every Monday at 9:00 to each client with an active project: progress on each project, what was finished last week, what is waiting for their approval and, when last week's review is due, a Rate last week button (this replaces the separate review form email for these clients).",
    variables: { client_name: "HB Elan", company_name: "Hifi Marketing and Technologies", week: "9 to 15 Nov 2026", projects: "HB Elan social: 45% done", finished: "Reel for the Eid offer, November ad set", waiting: "2 designs and 1 post to approve", requests: "1 accepted, 1 waiting", next: "Launch video due 20 Nov", project_manager: "Naghma Riaz", link: "https://hifimarketing.co/portal", review_link: "https://hifimarketing.co/review/sample", review_note: "How did we do? Rate last week with the button at the bottom (about a minute, no password; the link works for 14 days)." },
    blocks: { label: "Weekly update", details: [["Week", "{{week}}"], ["Progress", "{{projects}}"], ["Finished last week", "{{finished}}"], ["Waiting for your approval", "{{waiting}}"], ["Your requests", "{{requests}}"], ["Coming up", "{{next}}"], ["Project manager", "{{project_manager}}"], ["Your feedback", "{{review_note}}"]], secondary: { label: "Rate last week", url: "{{review_link}}" } },
    buttonUrlVar: "link",
    defaults: {
      subject: "Your weekly project update ({{week}})",
      preheader: "Progress, finished work and anything waiting for you.",
      heading: "Your week with us",
      body: "Dear {{client_name}},\n\nHere is how your projects moved last week. Anything waiting for your approval is listed below; you can approve it, comment or ask for something new in your client portal.",
      buttonLabel: "Open your portal",
    },
  },
  {
    key: "statement_sent", name: "Account statement email", audience: "Clients",
    description: "The message that carries an account statement PDF to a client.",
    variables: { client_name: "Acme Traders", as_of: "2026-10-31", company_name: "Hifi Marketing and Technologies", portal_link: "https://hifimarketing.co/portal" },
    blocks: { label: "Billing", details: [["Statement date", "{{as_of}}"]] },
    buttonUrlVar: "portal_link",
    defaults: {
      subject: "Account statement from {{company_name}}",
      preheader: "Your account statement is attached as a PDF.",
      heading: "Your account statement",
      body: "Dear {{client_name}},\n\nPlease find your account statement attached. If anything looks wrong, reply to this email and we will check it.",
      buttonLabel: "Open your client portal",
    },
  },
];

export const systemTemplate = (key: string) => SYSTEM_TEMPLATES.find((t) => t.key === key) ?? null;

// Variables every follow-up email can use, with preview samples.
export const FOLLOW_UP_VARIABLES: Record<string, string> = {
  first_name: "Omar", lead_name: "Omar Siddiqui", lead_company: "Acme Traders", service: "Social media marketing",
  owner_name: "Bilal Ahmed", owner_first_name: "Bilal", owner_email: "bilal@hifimarketing.co", owner_phone: "+923001234567",
  company_name: "Hifi Marketing and Technologies", website: "https://hifimarketing.co",
};

// Starter follow-up series (day 0, 2, 5 and 10), created when someone sets up their first sequence.
export const STARTER_FOLLOW_UPS: { key: string; name: string; delayDays: number; content: TemplateContent }[] = [
  {
    key: "followup_welcome", name: "Follow-up 1: thanks for reaching out", delayDays: 0,
    content: {
      subject: "Thanks for reaching out, {{first_name}}",
      preheader: "Here is what happens next.",
      heading: "Great to meet you, {{first_name}}",
      body: "Thank you for getting in touch with {{company_name}}. I'm {{owner_first_name}}, and I'll be your point of contact.\n\nOver the next day I'll look at what you need and come back with ideas that fit your goals and budget. If it's easier to talk, just reply with a good time to call.",
      buttonLabel: "Book a quick call", buttonUrl: "mailto:{{owner_email}}?subject=Call%20about%20{{service}}",
      highlights: "Strategy first | A plan built around your goals, not a template\nCreative that converts | Content, ads and design under one roof\nClear reporting | You always know what your budget is doing",
    },
  },
  {
    key: "followup_value", name: "Follow-up 2: how we help", delayDays: 2,
    content: {
      subject: "{{first_name}}, a few ideas for {{lead_company}}",
      preheader: "What we would do in your first 30 days.",
      heading: "Your first 30 days with us",
      body: "Hi {{first_name}},\n\nHere is how we usually start with businesses like yours:\n\n- **Week 1:** audit of your channels and competitors\n- **Week 2:** a content and ads plan with clear targets\n- **Weeks 3 and 4:** launch, measure and improve\n\nWould you like me to put a short proposal together for {{lead_company}}?",
      buttonLabel: "Yes, send me a proposal", buttonUrl: "mailto:{{owner_email}}?subject=Proposal%20for%20{{lead_company}}",
    },
  },
  {
    key: "followup_checkin", name: "Follow-up 3: quick check-in", delayDays: 5,
    content: {
      subject: "Quick question, {{first_name}}",
      preheader: "Is this still on your list?",
      heading: "Still thinking it over?",
      body: "Hi {{first_name}},\n\nI wanted to check whether {{service}} is still a priority for you this month. If the timing isn't right, no problem at all. If it is, a 15-minute call is usually enough to see whether we're a fit.\n\nYou can also reach me directly on {{owner_phone}}.",
      buttonLabel: "Reply to {{owner_first_name}}", buttonUrl: "mailto:{{owner_email}}",
    },
  },
  {
    key: "followup_last", name: "Follow-up 4: last note", delayDays: 10,
    content: {
      subject: "Should I close your file, {{first_name}}?",
      preheader: "Last email from me for now.",
      heading: "One last note from me",
      body: "Hi {{first_name}},\n\nI haven't heard back, so I'll assume now isn't the right time. I'll stop following up after this email.\n\nIf anything changes, just reply and we'll pick it up from where we left off. Wishing you and {{lead_company}} a great season.",
      buttonLabel: "Let's talk", buttonUrl: "mailto:{{owner_email}}",
    },
  },
];

export const TEMPLATE_LIMITS = { subject: 200, preheader: 200, heading: 160, body: 8000, buttonLabel: 60, buttonUrl: 500, highlights: 600, name: 120 } as const;
