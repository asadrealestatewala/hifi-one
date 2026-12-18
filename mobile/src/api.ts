import * as SecureStore from "expo-secure-store";

// The app talks to the same server as the website. Change it with EXPO_PUBLIC_API_URL when building.
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "https://hifimarketing.co").replace(/\/$/, "");
const KEY = "hifi_token";

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string, public data?: Record<string, unknown>) { super(message); }
}

let token: string | null = null;

// Whether the last request reached the server. The sync bar listens to it; it turns back on with the next answer.
let online = true;
const onlineListeners = new Set<(on: boolean) => void>();
export const isOnline = () => online;
export function onOnlineChange(fn: (on: boolean) => void) { onlineListeners.add(fn); return () => { onlineListeners.delete(fn); }; }
function setOnline(on: boolean) { if (on === online) return; online = on; onlineListeners.forEach((f) => f(on)); }
let onSignedOut: () => void = () => {};
export const setSignedOutHandler = (fn: () => void) => { onSignedOut = fn; };

export async function loadToken() { token = await SecureStore.getItemAsync(KEY); return token; }
export const hasToken = () => !!token;
export async function saveToken(t: string) { token = t; await SecureStore.setItemAsync(KEY, t); }
export async function clearToken() { token = null; await SecureStore.deleteItemAsync(KEY); }

// A form with files (field visits, receipts). Answers the status too, so an offline queue can tell "refused" from "try again".
export async function apiForm<T>(path: string, form: FormData): Promise<{ status: number; data: T & { error?: string; field?: string | null } }> {
  let res: Response;
  try { res = await fetch(`${API_URL}/api/mobile/v1/${path}`, { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body: form }); }
  catch (e) { setOnline(false); throw e; }
  setOnline(true);
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) { await clearToken(); onSignedOut(); }
  return { status: res.status, data };
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/mobile/v1/${path}`, {
      method: init.method ?? "GET",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    setOnline(false);
    throw new ApiError("Cannot reach the server. Check your connection and try again.", 0);
  }
  setOnline(true);
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) { await clearToken(); onSignedOut(); }
  if (!res.ok) throw new ApiError(data.error ?? "Something went wrong.", res.status, data.code, data);
  return data as T;
}

export type Me = {
  user: {
    id: string; name: string; email: string | null; phone: string | null; roles: string[]; kind: "staff" | "client" | "partner" | "vendor";
    can: {
      tasks: boolean; editTasks: boolean; attendance: boolean; leave: boolean; approvals?: boolean; hrToday?: boolean; hrPeople?: boolean; circulars?: boolean; items?: boolean;
      salesTeam?: boolean; editLeads?: boolean; demos?: boolean; fieldCapture?: boolean; fieldReview?: boolean;
      projects?: boolean; support?: boolean; supportManage?: boolean; contentManage?: boolean; contentPublish?: boolean;
      finance?: boolean; partners?: boolean; payslips?: boolean; commissions?: boolean; expenses?: boolean;
    };
    sections?: Section[];
  };
  timezone: string; today: string;
  tasks: { open: number; overdue: number; dueToday: number };
  notifications: { unread: number };
  pendingLeave: number;
  approvals?: { waiting: number };
  mail?: { mailboxes: number; unread: number };
  app?: { android: { version: string; url: string } | null };
  clockedIn: { since: string; mode: string; onBreak: boolean } | null;
};
export type TeamTask = { id: string; title: string; status: string; priority: string; dueDate: string | null; heldSince: string; assignee: string; project: { id: string; name: string } };
export type Task = { id: string; title: string; description: string | null; status: string; priority: string; blocked: boolean; dueDate: string | null; project: { id: string; name: string; number: string | null } };
export type Attendance = { open: { since: string; mode: string; onBreak: boolean; workedMinutes: number } | null; recent: { id: string; date: string; clockIn: string; clockOut: string | null; mode: string; workedMinutes: number }[] };
export type Leave = { year: string; types: { id: string; name: string }[]; balances: { type: string; allowance: number; approved: number; pending: number; remaining: number; available: number }[]; requests: { id: string; type: string; startDate: string; endDate: string; days: number; status: string; reason: string | null; decisionNote: string | null }[] };
export type Notice = { id: string; kind: string; title: string; body: string | null; link: string | null; read: boolean; createdAt: string };

// ----- client area (/api/mobile/v1/client/*) -----
export type ClientHome = { clientName: string; manager: { name: string; employeeNo: string | null } | null; outstanding: string[]; activeProjects: number; approvalsWaiting: number; openRequests: number; unread: number };
export type ClientProject = { id: string; number: string | null; name: string; status: string; deadline: string | null; progress: number; visibleTasks: number };
export type ClientComment = { id: string; body: string; at: string; author: string; mine: boolean };
export type ClientProjectDetail = { id: string; number: string | null; name: string; status: string; deadline: string | null; startDate: string | null; scope: string | null; progress: number; manager: string | null; tasks: { id: string; title: string; status: string; dueDate: string | null; comments: ClientComment[] }[] };
export type ClientInvoice = { id: string; number: string | null; status: string; currency: string; issueDate: string | null; dueDate: string | null; total: string; balance: string; owed: boolean };
export type ClientApprovals = {
  deliverables: { id: string; title: string; project: string; version: number; description: string | null; link: string | null; sentAt: string | null }[];
  posts: { id: string; title: string; platforms: string[]; postType: string; plannedDate: string | null; plannedTime: string | null; copy: string; hashtags: string | null }[];
};
export type ClientRequest = { id: string; number: string; subject: string; status: string; priority: string; updatedAt: string };
export type ClientRequestDetail = { id: string; number: string; subject: string; status: string; priority: string; messages: ClientComment[] };

// ----- staff team sections (/api/mobile/v1/approvals, team, hr/*) -----
export type ApprovalGroup = {
  key: string; label: string; what: string; count: number; webPath: string; onPhone: boolean; canReview: boolean; rejectNeedsReason: boolean;
  rows: { id: string; title: string; sub: string | null; who: string | null; waiting: string }[];
};
export type Approvals = { total: number; groups: ApprovalGroup[]; message?: string };
export type BoardPerson = {
  id: string; name: string; department: string | null; state: string; stateLabel: string; clockIn: string | null; clockOut: string | null;
  lateMinutes: number; note: string | null; onBreak: boolean; stillIn: boolean; openTasks: number; overdueTasks: number;
};
export type Board = { today: string | null; counts: Record<string, number>; onBreak: number; groups: { key: string; label: string; people: BoardPerson[] }[]; size?: number; waiting?: number };
export type StaffRow = { id: string; name: string; employeeNo: string; designation: string | null; department: string | null; email: string | null; phone: string | null };
export type People = { total: number; page: number; pageSize: number; people: StaffRow[] };
export type Person = {
  id: string; name: string; email: string | null; phone: string | null; department: string | null; manager: string | null; employeeNo: string; designation: string | null; joinDate: string | null; active: boolean;
  attendance: { from: string; to: string; totals: { expected: number; present: number; late: number; absent: number; leave: number; out: number; workedMinutes: number; lateMinutes: number }; days: { date: string; state: string; label: string; clockIn: string | null; clockOut: string | null; lateMinutes: number; note: string | null }[] } | null;
  leave: { type: string; allowance: number; approved: number; pending: number; remaining: number }[];
  items: { held: { id: string; number: string; name: string; condition: string; confirmed: boolean }[]; stock: { id: string; number: string; name: string }[]; conditions: { key: string; label: string }[] } | null;
  message?: string;
};
export type Circulars = {
  kinds: { key: string; label: string }[]; departments: { id: string; name: string }[];
  sent: { id: string; kind: string; title: string; to: string; at: string; recipients: number; read: number }[]; message?: string;
};
export type CircularDetail = { id: string; title: string; body: string; at: string; acknowledged: number; recipients: { name: string; readAt: string | null }[] };

// ----- team sections -----
export type Section = "sales" | "field" | "hr" | "team" | "projects" | "content" | "finance" | "owner" | "partners";

// ----- Sales (/sales/*) -----
export type LeadRow = { id: string; number: number; name: string; company: string | null; phone: string | null; email: string | null; nextFollowUp: string | null; lastContactAt: string | null; priority: string; stage: { id: string; name: string; isWon: boolean; isLost: boolean }; overdue?: boolean; owner?: string | null; mine?: boolean };
export type SalesToday = {
  followUps: LeadRow[];
  goal: { metric: string; label: string; done: number; target: number | null }[];
  team: { userId: string; name: string; calls: number; connected: number; meetings: number; conversionsThisMonth: number; overdueFollowUps: number; openLeads: number }[] | null;
  demosWaiting: number | null;
};
export type LeadList = { page: number; size: number; total: number; rows: LeadRow[] };
export type LeadDetail = {
  lead: LeadRow & { city: string | null; country: string | null; source: string | null; serviceInterest: string | null; dealValue: string | null; currency: string; clientId: string | null; createdAt: string; owner: string | null; mine: boolean };
  stages: { id: string; name: string; isWon: boolean; isLost: boolean }[];
  waitingForWon: boolean;
  activities: { id: string; kind: string; outcome: string | null; body: string | null; createdAt: string; by: string | null }[];
  message?: string;
};
export type Demos = {
  tab: "requested" | "scheduled"; total: number; counts: { requested: number; scheduled: number; done: number }; trainers: { id: string; name: string }[];
  rows: { id: string; status: string; mode: string | null; requestedAt: string; scheduledAt: string | null; requestedBy: string; trainer: string | null; product: string | null; business: { name: string; contact: string | null; phone: string | null; address: string | null; city: string | null }; leadId: string | null }[];
  message?: string;
};

// ----- Field (/field) -----
export type FieldToday = {
  outcomes: { value: string; label: string }[];
  mine: null | {
    product: string | null; businessLabel: string | null; target: number; done: number;
    revisits: { id: string; name: string; phone: string | null; address: string | null; lastVisitAt: string | null; lastOutcome: string | null }[];
    visits: { id: string; at: string; outcome: string; business: string; photos: number; needsDetails: boolean; located: boolean }[];
    demos: { id: string; status: string; business: string; scheduledAt: string | null }[];
  };
  team: { agentId: string; agentName: string; visits: number; target: number; interested: number; demosRequested: number; noLocation: number }[] | null;
};

// ---------- 0.6.0: Projects, Support, Content ----------
export type ProjectRow = { id: string; number: string; name: string; color?: string; status: string; deadline: string | null; client: string | null; iManage: boolean; tasks: number; done: number; progress: number; overdue: number; requests: number; deliverables: number };
export type Projects = { projects: ProjectRow[]; totals: { overdue: number; requests: number; deliverables: number } };
export type ProjectDetail = {
  project: { id: string; number: string; name: string; status: string; deadline: string | null; client: string | null; manager: string | null; done: number; open: number };
  tasks: { id: string; title: string; status: string; priority: string; due: string | null; overdue: boolean; blocked: boolean; assigneeId: string | null; assignee: string | null }[];
  team: { id: string; name: string; role: string | null }[];
  requests: { id: string; title: string; details: string | null; wantedBy: string | null; at: string }[];
  deliverables: { id: string; title: string; status: string; version: number; sentAt: string | null }[];
  canReassign: boolean; canDecideRequests: boolean; message?: string;
};
export type SupportRow = { id: string; number: string; subject: string; status: string; statusLabel: string; priority: string; client: string | null; assignee: string | null; at: string };
export type SupportList = { unassigned: number; mine: number; canManage: boolean; rows: SupportRow[] };
export type SupportDetail = {
  request: { id: string; number: string; subject: string; status: string; statusLabel: string; priority: string; client: string | null; openedAt: string };
  messages: { id: string; body: string; internal: boolean; at: string; by: string; fromClient: boolean }[];
  statuses: { value: string; label: string }[]; canManage: boolean; message?: string;
};
export type PostRow = { id: string; title: string; status: string; statusLabel: string; date: string | null; time: string | null; platforms: string[]; type: string; client: string | null; mine: boolean };
export type ContentWeek = { from: string; to: string; prev: string; next: string; week: PostRow[]; waiting: PostRow[] };
export type ContentDetail = {
  item: { id: string; title: string; copy: string; hashtags: string | null; brief: string | null; status: string; statusLabel: string; date: string | null; time: string | null; platforms: string[]; type: string; client: string };
  history: { id: string; from: string | null; to: string; comment: string | null; at: string; by: string | null }[];
  moves: { to: string; label: string; needsReason: boolean }[]; message?: string;
};

// ---------- 0.7.0: Owner, Finance, Partners, Me extras ----------
export type Money = { currency: string; amount: string };
export type OwnerToday = {
  month: { from: string; to: string };
  collected: Money[] | null; overdue: { count: number; amounts: Money[] } | null; leads: { fresh: number; total: number } | null;
  profit: { currency: string; revenue: string; expenses: string; net: string }[]; activeProjects: number;
  waiting: { followUps: number | null; vouchers: number | null; commissions: number | null; leave: number | null; notMarked: number | null; present: number | null; staff: number | null; lateTasks: number | null; openIssues: number | null };
};
export type FinanceToday = {
  today: (Money & { count: number })[]; month: (Money & { count: number })[];
  buckets: { bucket: string; count: number; amounts: Money[] }[];
  invoices: { id: string; number: string; client: string; phone: string | null; currency: string; outstanding: string; due: string | null; bucket: string }[];
  vouchers: { id: string; number: string; payee: string; description: string; amount: string; currency: string; status: string; date: string }[] | null;
};
export type PartnersInbox = {
  partners: number;
  applications: { id: string; name: string; phone: string; email: string; city: string; country: string; type: string; company: string | null; solutionCodes: string[]; salesExperience: string | null; createdAt: string }[];
  inquiries: { id: string; name: string; phone: string | null; email: string; city: string | null; type: string | null; message: string; createdAt: string }[];
  certificates: { id: string; partner: string; phone: string | null; solution: string; expiresAt: string; expired: boolean }[];
  message?: string;
};
export type Payslip = { id: string; period: string; currency: string; status: string; workingDays: number; unpaidDays: string; basic: string; allowance: string; bonus: string; commission: string; unpaidDeduction: string; gross: string; tax: string; net: string };
export type MyCommissions = { totals: { currency: string; waiting: string; approved: string; paid: string }[]; entries: { id: string; status: string; amount: string; currency: string; client: string | null; invoice: string | null; at: string }[] };
export type MyVouchers = { rows: { id: string; number: string; date: string; payee: string; description: string; amount: string; currency: string; status: string; decisionNote: string | null }[]; accounts: { id: string; code: string; name: string }[]; currencies: string[]; message?: string };

// ----- company mail (/api/mobile/v1/mail*) -----
export type MailBox = { id: string; address: string; name: string; canSend: boolean; unread: number };
export type MailFolder = "inbox" | "sent" | "archived";
export type MailHome = { mailboxes: MailBox[]; mailboxId: string | null; folder: MailFolder; threads: { id: string; subject: string; counterpart: string; snippet: string; unread: boolean; at: string; archived: boolean }[] };
export type MailConversation = {
  id: string; subject: string; counterpart: string; mailboxId: string; mailbox: string; archived: boolean; canSend: boolean;
  messages: { id: string; incoming: boolean; from: string; to: string[]; cc: string[]; text: string; at: string; attachments: string[]; status: string; error: string | null; sentBy: string | null }[];
};
