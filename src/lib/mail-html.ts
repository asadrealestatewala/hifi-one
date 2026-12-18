// Reading received email: clean plain text (previews, notifications, the phone app) and a safe copy of the designed
// (HTML) version for the Mailbox. The HTML is shown in a sandboxed frame with no scripts (see MailBody); this file is the
// second layer: it removes active content, and it decides which pictures may load. Pictures that live on the sender's
// servers stay off until the reader asks for them, and then load through Hifi One (mail-remote.ts), so the sender never
// sees the reader's address or learns when the email was opened.

// ---------- text ----------

const NAMED: Record<string, string> = {
  nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", reg: "®", copy: "©", trade: "™", middot: "·", bull: "•", hellip: "…",
  mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’", sbquo: "‚", ldquo: "“", rdquo: "”", bdquo: "„", laquo: "«", raquo: "»", lsaquo: "‹", rsaquo: "›",
  euro: "€", pound: "£", yen: "¥", cent: "¢", curren: "¤", deg: "°", times: "×", divide: "÷", plusmn: "±", micro: "µ", sect: "§", para: "¶",
  frac12: "½", frac14: "¼", frac34: "¾", sup1: "¹", sup2: "²", sup3: "³", iexcl: "¡", iquest: "¿", dagger: "†", Dagger: "‡", permil: "‰",
  larr: "←", rarr: "→", uarr: "↑", darr: "↓", harr: "↔", check: "✓", star: "☆", hearts: "♥", ensp: " ", emsp: " ", thinsp: " ",
  zwnj: "", zwj: "", shy: "", lrm: "", rlm: "",
  Agrave: "À", Aacute: "Á", Acirc: "Â", Atilde: "Ã", Auml: "Ä", Aring: "Å", AElig: "Æ", Ccedil: "Ç", Egrave: "È", Eacute: "É", Ecirc: "Ê", Euml: "Ë",
  Igrave: "Ì", Iacute: "Í", Icirc: "Î", Iuml: "Ï", Ntilde: "Ñ", Ograve: "Ò", Oacute: "Ó", Ocirc: "Ô", Otilde: "Õ", Ouml: "Ö", Oslash: "Ø",
  Ugrave: "Ù", Uacute: "Ú", Ucirc: "Û", Uuml: "Ü", Yacute: "Ý", szlig: "ß", agrave: "à", aacute: "á", acirc: "â", atilde: "ã", auml: "ä", aring: "å",
  aelig: "æ", ccedil: "ç", egrave: "è", eacute: "é", ecirc: "ê", euml: "ë", igrave: "ì", iacute: "í", icirc: "î", iuml: "ï", ntilde: "ñ",
  ograve: "ò", oacute: "ó", ocirc: "ô", otilde: "õ", ouml: "ö", oslash: "ø", ugrave: "ù", uacute: "ú", ucirc: "û", uuml: "ü", yacute: "ý", yuml: "ÿ",
};

// Characters that take no space on screen: email builders pad previews with them, and in plain text they only add noise.
const INVISIBLE = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u206A-\u206F\u3164\uFEFF\uFFA0]/g;

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,8});?/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code < 1 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return "";
      return String.fromCodePoint(code);
    }
    return Object.prototype.hasOwnProperty.call(NAMED, body) ? NAMED[body] : whole;
  });
}

// Plain text people can read: codes such as &reg; and &#8203; decoded, invisible padding removed, embedded pictures
// (long data:...;base64 runs) dropped, every line trimmed and runs of blank lines shortened to one.
export function cleanMailText(raw: string): string {
  return decodeEntities(raw)
    .replace(/\r\n?/g, "\n")
    .replace(/\[?\s*data:[a-z]+\/[a-z0-9.+-]+;base64,[a-z0-9+/=\s]{20,}\]?/gi, "")
    .replace(/[A-Za-z0-9+/=]{200,}/g, "")
    .replace(INVISIBLE, "")
    .replace(/[\t\u00A0 ]+/g, " ")
    .split("\n").map((l) => l.trim()).join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function htmlToText(html: string): string {
  const s = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(head|style|script|title|template)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<\/(p|div|tr|table|h[1-6]|ul|ol|blockquote|section|article|header|footer)\s*>/gi, "\n")
    .replace(/<\/t[dh]\s*>/gi, " ")
    .replace(/<[^>]+>/g, "");
  return cleanMailText(s);
}

// ---------- designed (HTML) version ----------

export type ImageRewrite = {
  images: boolean; // the reader asked to load pictures from the sender's servers
  remote: (url: string) => string; // same-site address that loads one remote picture through Hifi One
  inline: (cid: string) => string; // same-site address of a picture sent inside the email (cid:)
};

const SAFE_DATA_IMAGE = /^data:image\/(png|jpe?g|gif|webp|avif|bmp);base64,[a-z0-9+/=\s]+$/i;

// One picture address -> what the frame may load ("" = nothing). Counts the ones held back.
function imageSource(raw: string, o: ImageRewrite, held: { n: number }): string {
  const src = decodeEntities(raw.trim()).replace(/[\u0000-\u001F\s]+/g, (m) => (m.includes(" ") ? " " : ""));
  if (!src) return "";
  if (SAFE_DATA_IMAGE.test(src)) return src;
  if (/^cid:/i.test(src)) return o.inline(src.slice(4).replace(/^<|>$/g, ""));
  if (/^https?:\/\//i.test(src) || src.startsWith("//")) {
    if (!o.images) { held.n++; return ""; }
    return o.remote(src.startsWith("//") ? `https:${src}` : src);
  }
  return "";
}

const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function rewriteCssUrls(css: string, o: ImageRewrite, held: { n: number }): string {
  return css
    .replace(/@import[^;]*;?/gi, "")
    .replace(/expression\s*\(/gi, "(")
    .replace(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi, (_m, _q, u: string) => {
      const s = imageSource(u, o, held);
      return s ? `url("${s.replace(/"/g, "%22")}")` : "none";
    });
}

const DROP_WITH_CONTENT = /<(script|iframe|frame|frameset|object|embed|applet|noembed|template|title|xml)\b[\s\S]*?<\/\1\s*>/gi;
const DROP_TAG = /<\/?(script|iframe|frame|frameset|object|embed|applet|noembed|template|meta|base|link|form|input|button|select|textarea|option|portal)\b[^>]*>/gi;
const URL_ATTRS = new Set(["href", "action", "formaction", "xlink:href", "poster", "data", "lowsrc", "dynsrc", "ping"]);

// Rewrites the attributes of one start tag: event handlers out, link targets checked, picture addresses decided.
function cleanTag(name: string, attrs: string, o: ImageRewrite, held: { n: number }): string {
  const out: string[] = [];
  const re = /([^\s"'<>\/=]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'=<>`]+))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrs))) {
    const key = m[1].toLowerCase();
    let val = m[2] ?? "";
    if (val.startsWith('"') || val.startsWith("'")) val = val.slice(1, -1);
    if (key.startsWith("on") || key === "srcset" || key === "formaction" || key === "srcdoc" || key === "target" || key === "rel") continue;
    if (key === "src" || key === "background") {
      if (name === "img" || name === "image" || key === "background") {
        const s = imageSource(val, o, held);
        if (s) out.push(`${key}="${escAttr(s)}"`);
      }
      continue; // audio, video, source and anything else with a src: not loaded
    }
    if (key === "style") { out.push(`style="${escAttr(rewriteCssUrls(decodeEntities(val), o, held))}"`); continue; }
    if (URL_ATTRS.has(key)) {
      const v = decodeEntities(val).replace(/[\u0000-\u0020]+/g, "");
      if (key === "href" && /^(https?:|mailto:|tel:)/i.test(v)) out.push(`href="${escAttr(decodeEntities(val).trim())}"`);
      else if (key === "href" && v.startsWith("#")) out.push(`href="${escAttr(v)}"`);
      continue; // javascript:, data:, vbscript: and relative links are dropped
    }
    out.push(m[2] === undefined ? key : `${key}="${escAttr(decodeEntities(val))}"`);
  }
  if (name === "a") out.push('target="_blank"', 'rel="noopener noreferrer nofollow"');
  return `<${name}${out.length ? " " + out.join(" ") : ""}>`;
}

const FRAME_STYLE = "html,body{margin:0;padding:0;background:#fff;color:#111;}body{padding:12px;font:14px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;overflow-wrap:anywhere;}img{max-width:100%;height:auto;}table{max-width:100%!important;}pre{white-space:pre-wrap;}";

// The safe, self-contained page for the frame, and how many pictures were held back.
export function prepareMailHtml(html: string, o: ImageRewrite): { html: string; heldImages: number } {
  const held = { n: 0 };
  let s = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "").replace(/<!doctype[^>]*>/gi, "").replace(/<\?xml[^>]*>/gi, "");
  s = s.replace(DROP_WITH_CONTENT, "").replace(DROP_TAG, "");
  const styles: string[] = [];
  s = s.replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, (_m, css: string) => { styles.push(rewriteCssUrls(css, o, held).replace(/<\/?style/gi, "")); return ""; });
  const body = /<body\b([^>]*)>([\s\S]*?)(<\/body\s*>|$)/i.exec(s);
  const bodyAttrs = body ? body[1] : "";
  s = (body ? body[2] : s).replace(/<\/?(html|head|body)\b[^>]*>/gi, "");
  s = s.replace(/<([a-z][a-z0-9:-]*)(\s[^>]*?)?\s*(\/?)>/gi, (_m, tag: string, attrs: string | undefined, self: string) => {
    const t = cleanTag(tag.toLowerCase(), attrs ?? "", o, held);
    return self ? t.replace(/>$/, " />") : t;
  });
  const bodyTag = cleanTag("body", bodyAttrs, o, held);
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><base target="_blank"><style>${FRAME_STYLE}</style>${styles.map((c) => `<style>${c}</style>`).join("")}</head>${bodyTag}${s}</body></html>`;
  return { html: doc, heldImages: held.n };
}
