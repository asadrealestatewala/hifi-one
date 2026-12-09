"use client";

import { useState } from "react";
import { attachmentProblem } from "@/lib/mail-limits";

// File picker for mailbox emails. Checks the number and size of files in the browser, so an oversized upload is
// refused with a clear message here instead of being cut off on its way to the server (which shows an error page).
export function MailAttachmentsField() {
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div>
      <label className="label" htmlFor="attachments">Attachments (optional)</label>
      <input
        id="attachments" name="attachments" type="file" multiple className="input"
        accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.docx,.xlsx,.csv,.txt,.mp4"
        aria-invalid={problem ? true : undefined} aria-describedby="attachments-help"
        onChange={(e) => {
          const msg = attachmentProblem(Array.from(e.currentTarget.files ?? []));
          setProblem(msg);
          // Clear the choice so the email can still be sent without the files
          if (msg) e.currentTarget.value = "";
        }}
      />
      {problem
        ? <p id="attachments-help" role="alert" className="mt-1 text-xs text-danger">{problem}</p>
        : <p id="attachments-help" className="mt-1 text-xs text-muted">Up to 5 files, 12 MB together. PDF, images, Word, Excel, CSV, text or MP4.</p>}
    </div>
  );
}
