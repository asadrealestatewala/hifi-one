import type { Section } from "./api";

// What each team section is called and what it holds, for the Work tab's switcher and the Home screen.
export const SECTION_INFO: Record<Section, { label: string; blurb: string }> = {
  owner: { label: "Overview", blurb: "Cash, money owed, the pipeline, staff in today and late projects." },
  sales: { label: "Sales", blurb: "Follow-ups due, your leads, the day's goal." },
  field: { label: "Field", blurb: "Log visits with photos and location, today's count." },
  hr: { label: "HR", blurb: "Who is in today, the staff directory and circulars." },
  team: { label: "My team", blurb: "Your reports today and their open work." },
  projects: { label: "Projects", blurb: "Your projects, late tasks, client requests and support." },
  content: { label: "Content", blurb: "This week's posts and what waits for review." },
  finance: { label: "Finance", blurb: "Money in, unpaid invoices and vouchers to review." },
  partners: { label: "Partners", blurb: "New partner inquiries, applications and certificates." },
};
// The order sections appear in, whatever order the server lists them
export const SECTION_ORDER: Section[] = ["owner", "sales", "field", "projects", "content", "hr", "team", "finance", "partners"];
export const sortSections = (s: Section[]) => SECTION_ORDER.filter((k) => s.includes(k));
