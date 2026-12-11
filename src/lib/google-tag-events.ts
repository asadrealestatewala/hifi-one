// Tells Google Analytics that the public website brought a lead. Sends the kind of form and the chosen topic only, never what the visitor
// typed. Does nothing where the tag is not loaded (development, tests, blocked by the browser). The CRM stays the source of truth for leads.
type TagWindow = { gtag?: (...args: unknown[]) => void };

export function trackLead(form: "contact", topic = "", w: TagWindow | undefined = typeof window === "undefined" ? undefined : (window as unknown as TagWindow)) {
  if (topic === "Careers") return; // a job enquiry is not a lead
  try { w?.gtag?.("event", "generate_lead", { form, topic: topic || "not chosen" }); } catch { /* a blocked tag must never break the form */ }
}
