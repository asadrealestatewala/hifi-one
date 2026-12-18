// Plain-text instructions (a task description) turned into simple blocks for reading: paragraphs, numbered steps and bullets,
// with http(s) links picked out. Pure and framework-free; the screen builds React nodes from it, never raw HTML.

export type Inline = { kind: "text"; text: string } | { kind: "link"; href: string; text: string };
export type Block =
  | { kind: "para"; lines: Inline[][] }
  | { kind: "steps"; start: number; items: Inline[][] }
  | { kind: "bullets"; items: Inline[][] };

const STEP = /^\s*(\d{1,3})[.)]\s+(.*)$/;
const BULLET = /^\s*[-*•]\s+(.*)$/;
const URL_RE = /https?:\/\/[^\s<>"']+/gi;

// Splits one line into text and links. Only http and https become links; trailing punctuation stays outside the link.
export function inline(line: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of line.matchAll(URL_RE)) {
    let href = m[0];
    const trail = /[.,;:!?)\]]+$/.exec(href);
    if (trail) href = href.slice(0, -trail[0].length);
    const at = m.index ?? 0;
    if (at > last) out.push({ kind: "text", text: line.slice(last, at) });
    out.push({ kind: "link", href, text: href });
    last = at + href.length;
  }
  if (last < line.length) out.push({ kind: "text", text: line.slice(last) });
  return out;
}

export function toBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    const prev = blocks[blocks.length - 1];
    if (!line.trim()) { blocks.push({ kind: "para", lines: [] }); continue; } // blank line ends the current block
    const step = STEP.exec(line);
    if (step) {
      if (prev?.kind === "steps") prev.items.push(inline(step[2]));
      else blocks.push({ kind: "steps", start: Number(step[1]), items: [inline(step[2])] });
      continue;
    }
    const bullet = BULLET.exec(line);
    if (bullet) {
      if (prev?.kind === "bullets") prev.items.push(inline(bullet[1]));
      else blocks.push({ kind: "bullets", items: [inline(bullet[1])] });
      continue;
    }
    if (prev?.kind === "para" && prev.lines.length > 0) prev.lines.push(inline(line.trim()));
    else blocks.push({ kind: "para", lines: [inline(line.trim())] });
  }
  return blocks.filter((b) => (b.kind === "para" ? b.lines.length > 0 : b.items.length > 0));
}
