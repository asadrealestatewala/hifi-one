// Short "it worked" (or "it didn't") messages that appear for a few seconds in the corner, instead of a banner that
// pushes the page down. Two ways in:
// - in the browser, after an action returns: toast("Task moved to Done");
// - from a server action that redirects: redirect(withToast("/projects/x?tab=tasks", "task-added")).
// The second only carries a KEY from the list below, never free text, so nobody can send a link that shows a made-up message.

export type ToastKind = "ok" | "error";

export const TOAST_MESSAGES = {
  "task-added": "Task added",
  "project-created": "Project created",
  "client-added": "Client added",
  "lead-added": "Lead added",
  saved: "Saved",
} as const;

export type ToastKey = keyof typeof TOAST_MESSAGES;

export const TOAST_PARAM = "toast";
export const TOAST_EVENT = "hifi:toast";

export function toastMessage(key: string | null | undefined): string | null {
  return key && Object.prototype.hasOwnProperty.call(TOAST_MESSAGES, key) ? TOAST_MESSAGES[key as ToastKey] : null;
}

// Adds ?toast=<key> to an in-app address, keeping its other query values and any #anchor.
export function withToast(href: string, key: ToastKey): string {
  const hashAt = href.indexOf("#");
  const base = hashAt === -1 ? href : href.slice(0, hashAt);
  const hash = hashAt === -1 ? "" : href.slice(hashAt);
  const q = base.indexOf("?");
  const path = q === -1 ? base : base.slice(0, q);
  const params = new URLSearchParams(q === -1 ? "" : base.slice(q + 1));
  params.set(TOAST_PARAM, key);
  return `${path}?${params.toString()}${hash}`;
}

export type ToastDetail = { message: string; kind: ToastKind };

export function toast(message: string, kind: ToastKind = "ok"): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<ToastDetail>(TOAST_EVENT, { detail: { message, kind } }));
}
