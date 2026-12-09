// Limits for files sent with a mailbox email. Kept apart from mailboxes.ts so the browser can check them before
// uploading: a request larger than the server accepts never reaches the app, and the person would only see an error page.
export const MAIL_MAX_ATTACHMENTS = 5;
export const MAIL_MAX_ATTACHMENT_BYTES = 12 * 1024 * 1024;

// What is wrong with the chosen files, in words the sender can act on, or null when they can be sent.
export function attachmentProblem(files: { name: string; size: number }[]): string | null {
  const real = files.filter((f) => f.size > 0 || f.name);
  if (real.length > MAIL_MAX_ATTACHMENTS) return `Attach at most ${MAIL_MAX_ATTACHMENTS} files. You chose ${real.length}.`;
  const total = real.reduce((n, f) => n + f.size, 0);
  if (total > MAIL_MAX_ATTACHMENT_BYTES) {
    const mb = (total / 1024 / 1024).toFixed(1);
    return `Attachments can be at most ${MAIL_MAX_ATTACHMENT_BYTES / 1024 / 1024} MB together. These files are ${mb} MB. Send a smaller file, or share a link to it in the message.`;
  }
  return null;
}
