import * as SecureStore from "expo-secure-store";

// The app talks to the same server as the website. Change it with EXPO_PUBLIC_API_URL when building.
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "https://hifimarketing.co").replace(/\/$/, "");
const KEY = "hifi_token";

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message); }
}

let token: string | null = null;
let onSignedOut: () => void = () => {};
export const setSignedOutHandler = (fn: () => void) => { onSignedOut = fn; };

export async function loadToken() { token = await SecureStore.getItemAsync(KEY); return token; }
export async function saveToken(t: string) { token = t; await SecureStore.setItemAsync(KEY, t); }
export async function clearToken() { token = null; await SecureStore.deleteItemAsync(KEY); }

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/mobile/v1/${path}`, {
      method: init.method ?? "GET",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError("Cannot reach the server. Check your connection and try again.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) { await clearToken(); onSignedOut(); }
  if (!res.ok) throw new ApiError(data.error ?? "Something went wrong.", res.status, data.code);
  return data as T;
}

export type Me = {
  user: {
    id: string; name: string; email: string | null; phone: string | null; roles: string[]; kind: "staff" | "client";
    can: { tasks: boolean; editTasks: boolean; attendance: boolean; leave: boolean; approvals?: boolean; hrToday?: boolean; hrPeople?: boolean; circulars?: boolean; items?: boolean };
    sections?: ("hr" | "team")[];
  };
  timezone: string; today: string;
  tasks: { open: number; overdue: number; dueToday: number };
  notifications: { unread: number };
  pendingLeave: number;
  approvals?: { waiting: number };
  app?: { android: { version: string; url: string } | null };
  clockedIn: { since: string; mode: string; onBreak: boolean } | null;
};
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
