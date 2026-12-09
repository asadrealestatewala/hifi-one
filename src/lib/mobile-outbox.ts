// Actions the mobile app saved while offline arrive later from its Outbox, each with the app's own id (clientRef). A signal can drop
// after the server acted but before the phone heard back, so the phone sends again; the receipt makes that second send answer the
// first result instead of acting twice. Field visits keep their own clientRef on ProspectVisit (field-visits.ts); this covers the rest.
import type { PrismaClient } from "@prisma/client";

export const isClientRef = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{6,64}$/.test(v);

export type Once<T> = { repeat: true; resultId: string | null } | { repeat: false; result: T };

// Runs `act` once per (person, clientRef). A refusal (an error thrown by `act`) frees the id again, so the person can correct the
// action and send it once more; only a completed action is remembered.
export async function oncePerClientRef<T>(db: PrismaClient, p: { userId: string; clientRef: string; kind: string }, act: () => Promise<T>, idOf: (r: T) => string | null): Promise<Once<T>> {
  let receiptId: string;
  try {
    receiptId = (await db.mobileReceipt.create({ data: { userId: p.userId, clientRef: p.clientRef, kind: p.kind } })).id;
  } catch {
    const seen = await db.mobileReceipt.findUnique({ where: { userId_clientRef: { userId: p.userId, clientRef: p.clientRef } } });
    return { repeat: true, resultId: seen?.resultId ?? null };
  }
  try {
    const result = await act();
    await db.mobileReceipt.update({ where: { id: receiptId }, data: { resultId: idOf(result) } });
    return { repeat: false, result };
  } catch (e) {
    await db.mobileReceipt.delete({ where: { id: receiptId } }).catch(() => {});
    throw e;
  }
}

// Receipts older than this are no longer needed: the app gives up on an action long before (30 days on the phone).
export const RECEIPT_DAYS = 45;
export const pruneReceipts = (db: PrismaClient, now = new Date()) =>
  db.mobileReceipt.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - RECEIPT_DAYS * 86_400_000) } } });
