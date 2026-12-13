// Asad bin Zaman's consultant page (/site/asad). Every fact here comes from his LinkedIn profile (linkedin.com/in/asadbzaman,
// read 2026-12-13) or from results he has published there. Do not add achievements, clients or credentials that are not on record.
// Asad's choices (2026-12-13): title "CMO, Hifi Marketing and Technologies Asia"; Homz.pk is never shown; Mercedes-Benz shown without years.

export const ASAD = {
  name: "Engr Asad bin Zaman",
  title: "Business and Marketing Consultant",
  role: "CMO, Hifi Marketing and Technologies Asia",
  linkedin: "https://www.linkedin.com/in/asadbzaman",
  photo: { src: "/site/images/sir asad.png", width: 496, height: 497 },
};

export const PROOF = [
  { value: "93.7M", label: "Views in three months for YADEA" },
  { value: "8.6×", label: "More views than the quarter before" },
  { value: "+86%", label: "Organic enquiries for YADEA" },
  { value: "30,000+", label: "Quality leads a month for a Client, against a 20,000 target" },
];

export const CASE_YADEA = {
  eyebrow: "Case study · YADEA",
  title: "Making the Global No. 1 EV brand No. 1 in a new market",
  intro: "Hifi Marketing and Technologies took over YADEA Pakistan's social media and worked with YADEA's marketing leadership on a joint B2B and B2C strategy for mass-market adoption.",
  did: [
    "Joint B2B and B2C strategy, set with YADEA's Marketing Director",
    "Launch campaigns for the Rubin L, Velax, T5L and GT70 models",
    "Support for nationwide dealership expansion",
    "Web portals for dealership management and customer support",
    "Dealership training on the YADEA CRM",
  ],
  results: [
    { value: "93.7M", label: "Views in three months" },
    { value: "8.6×", label: "The previous quarter" },
    { value: "20M", label: "People reached" },
    { value: "+86%", label: "Organic enquiries" },
  ],
  next: "Next target: 20,000+ leads a month.",
};

export const SECOND_RESULT = {
  title: "Performance campaign that beat every KPI",
  text: "For a Client across B2B and B2C, the campaign combined strong brand reputation with full sales, service and customer support follow-through.",
  rows: [
    { label: "Impressions", target: "20M", got: "50M+" },
    { label: "Quality leads per month", target: "20,000", got: "30,000+" },
    { label: "Cost per lead", target: "Reduce", got: "Significantly lower" },
  ],
};

export type HelpArea = { icon: "globe" | "repeat" | "megaphone" | "users" | "star" | "briefcase"; title: string; text: string };
export const HELP: HelpArea[] = [
  { icon: "globe", title: "Go-to-market strategy", text: "Market entry plans that phase your investment, test demand first and build the partner or dealer network before the big launch." },
  { icon: "repeat", title: "Sales funnel architecture", text: "One mapped journey from the first ad to the signed Client, with email funnels that keep warm leads moving." },
  { icon: "megaphone", title: "Lead generation systems", text: "Meta, Google Ads and AI-powered performance campaigns built around cost per lead and lead quality, not vanity reach." },
  { icon: "users", title: "CRM and WhatsApp automation", text: "Every lead answered fast, followed up on time and tracked to revenue, so sales never lose an enquiry." },
  { icon: "star", title: "Brand growth", text: "Positioning, brand architecture and campaign management that make a brand the obvious choice in its market." },
  { icon: "briefcase", title: "Sales and marketing alignment", text: "Shared targets, sales planning models and team coaching so marketing delivers the leads sales can close." },
];

export const STEPS = [
  { title: "Strategy call", text: "A free 30-minute call about your market, goals and current numbers." },
  { title: "Growth audit", text: "We review your funnel, ads, CRM and sales follow-up and find where revenue leaks." },
  { title: "90-day plan", text: "A written plan with channels, budget, targets and the KPIs we will report on." },
  { title: "Delivery and reporting", text: "The Hifi team runs the plan with you, with clear reporting against every KPI." },
];

export type Role = { title: string; org: string; place: string; when?: string; points?: string[] };
export const EXPERIENCE: Role[] = [
  { title: "Chief Marketing Officer", org: "Hifi Marketing and Technologies Asia", place: "Asia", when: "Current", points: ["Leads marketing and growth consulting for Clients across Asia, including YADEA."] },
  { title: "Chief Marketing Officer", org: "Hifi Marketing Global", place: "United Kingdom", when: "Nov 2023 to present" },
  { title: "Chief Marketing Officer", org: "Hifi Marketing Global", place: "Florida, United States", when: "Jan 2019 to present" },
  {
    title: "Marketing Head, Corporate Management Department",
    org: "Mercedes-Benz AG",
    place: "Stockholm, Sweden (contract)",
    points: [
      "Worked on statistics for market objectives and industry data surveys.",
      "Took part in collaborative projects on 15 strategic objectives.",
      "Co-authored a white paper on internal company changes and future direction goals.",
    ],
  },
];

export const DEGREE = { title: "Bachelor's degree, Civil Engineering", org: "The University of Lahore" };

const cr = (id: string) => `https://www.coursera.org/account/accomplishments/records/${id}`;
export type Cert = { name: string; href: string; lead?: boolean; note?: string };
export type CertGroup = { issuer: string; title: string; certs: Cert[] };
export const CERT_GROUPS: CertGroup[] = [
  {
    issuer: "Google",
    title: "Digital marketing and e-commerce",
    certs: [
      { name: "Google Digital Marketing & E-commerce Professional Certificate", href: "https://www.coursera.org/account/accomplishments/professional-cert/certificate/1W613LEWCO5G", lead: true },
      { name: "Foundations of Digital Marketing and E-commerce", href: cr("EZ2N9LALU8VT") },
      { name: "Attract and Engage Customers with Digital Marketing", href: cr("KV0VU1BSX8BV") },
      { name: "Think Outside the Inbox: Email Marketing", href: cr("WTK0QMWMXNDS") },
      { name: "Assess for Success: Marketing Analytics and Measurement", href: cr("QSV26ASM017N") },
      { name: "Make the Sale: Build, Launch, and Manage E-commerce Stores", href: cr("J3SMFFXGXTNM") },
    ],
  },
  {
    issuer: "Google Skillshop",
    title: "Google Ads",
    certs: [{ name: "AI-Powered Performance Ads Certification", href: "https://skillshop.credential.net/d8ac5863-0bf5-4718-8492-50804c9502ac", lead: true, note: "Valid to Dec 2026" }],
  },
  {
    issuer: "University of Colorado Boulder · Pearson",
    title: "Project management",
    certs: [
      { name: "Project Management Specialization, University of Colorado Boulder", href: "https://www.coursera.org/account/accomplishments/specialization/certificate/O9PLV8V6PAHY", lead: true },
      { name: "Project Management: Foundations and Initiation", href: cr("0UXL4K9A1S6L") },
      { name: "Project Planning and Execution", href: cr("K7MOA97QR5VE") },
      { name: "Agile Project Management", href: cr("F0LTI2V3AFNG") },
      { name: "PMP Certification: Unit 1, Pearson", href: cr("BXTY54NHQZ75") },
    ],
  },
  {
    issuer: "Fundação Instituto de Administração (FIA)",
    title: "Strategic sales management",
    certs: [
      { name: "Strategic Sales Management Specialization", href: "https://www.coursera.org/account/accomplishments/specialization/Q9SUKNUBRY88", lead: true },
      { name: "Effective Sales: An Overview", href: cr("354Q7816Y31Y") },
      { name: "Sales Strategy", href: cr("7O1XLU8Q5WEB") },
      { name: "Models & Frameworks to Support Sales Planning", href: cr("PV0IS5YH54LL") },
      { name: "Sales & Marketing Alignment", href: cr("O08KBUX0TMBY") },
      { name: "Strategic Sales Management Final Project", href: cr("Z322DJK1Q116") },
    ],
  },
];
export const CERT_COUNT = CERT_GROUPS.reduce((n, g) => n + g.certs.length, 0);

export const FAQ = [
  { q: "Who do you work with?", a: "Brands and growing companies that need more qualified leads and a clear plan to turn them into Clients, from market entry to scaling an existing team." },
  { q: "What happens on the strategy call?", a: "We look at your market, your current numbers and your goals. You leave with the two or three changes that would move revenue fastest, whether or not we work together." },
  { q: "Do you only advise, or does your team deliver too?", a: "Both. I set the strategy and the Hifi Marketing and Technologies team delivers it: ads, content, funnels, CRM and automation, websites and software." },
  { q: "Do you work with Clients outside Asia?", a: "Yes. Hifi has offices in the United States, the United Kingdom, the UAE and Pakistan, and works with Clients across all four." },
  { q: "How do you measure success?", a: "Against KPIs agreed before we start, such as leads per month, cost per lead and revenue, with regular reporting against each one." },
];
