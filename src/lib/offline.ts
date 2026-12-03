"use client";

/**
 * Offline submission queue (IndexedDB).
 *
 * Guarantees:
 * - The internal transaction ID is generated ON THE DEVICE before sync
 *   (collision-resistant Crockford base32, server-enforced uniqueness).
 * - Photos are retained locally until the server confirms the transaction.
 * - Idempotency keys make retries safe: a retried submission can never create
 *   a duplicate transaction (the server returns the existing record).
 * - A submission is never shown as "received" before the server confirmed it.
 */
import { newInternalId } from "@/lib/ids";
import { apiUpload, ApiError } from "@/lib/client-api";
import type { QueuedSubmission, QueueStatus } from "@/lib/types";

const DB_NAME = "receipt-control";
const DB_VERSION = 1;
const STORE = "queue";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "localId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function put(record: QueuedSubmission): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function allQueued(): Promise<QueuedSubmission[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
    req.onsuccess = () => resolve((req.result as QueuedSubmission[]).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    req.onerror = () => reject(req.error);
  });
}

type QueuedFile = { name: string; mime: string; dataUrl: string; docType: string; origin: string };

export async function enqueue(
  payload: Record<string, unknown>,
  files: QueuedFile[],
): Promise<QueuedSubmission> {
  const internalId = (payload.internal_id as string) || newInternalId();
  const record: QueuedSubmission = {
    localId: crypto.randomUUID(),
    status: "pending",
    attempts: 0,
    lastError: null,
    createdAt: new Date().toISOString(),
    syncedAt: null,
    serverExpenseId: null,
    internalId,
    payload: { ...payload, internal_id: internalId, idempotency_key: crypto.randomUUID() },
    files,
  };
  await put(record);
  emit();
  void syncQueue(); // attempt immediately when online
  return record;
}

async function update(record: QueuedSubmission): Promise<void> {
  await put(record);
  emit();
}

/* ------------------------------ sync engine -------------------------------- */

let syncing = false;

export async function syncQueue(bearer?: string): Promise<{ synced: number; failed: number; pending: number }> {
  if (syncing || typeof navigator === "undefined" || !navigator.onLine) {
    return { synced: 0, failed: 0, pending: (await allQueued()).filter((r) => r.status === "pending").length };
  }
  syncing = true;
  let synced = 0;
  let failed = 0;
  try {
    const records = (await allQueued()).filter((r) => r.status === "pending" || r.status === "failed");
    for (const record of records) {
      record.status = "uploading";
      await update(record);
      try {
        // 1) transaction creation - idempotent via idempotency_key
        const res = await fetch("/api/expenses", {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-RC-Source": "sync",
            ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
          },
          body: JSON.stringify(record.payload),
        });
        const body = (await res.json().catch(() => null)) as { expense?: { id: string } } | null;
        if (!res.ok || !body?.expense) {
          throw new ApiError(res.status, (body as { error?: string; message?: string } | null)?.error ?? `HTTP ${res.status}`);
        }
        record.serverExpenseId = body.expense.id;
        // 2) evidence uploads (photos were retained locally until this ack)
        for (const f of record.files) {
          const blob = await (await fetch(f.dataUrl)).blob();
          const form = new FormData();
          form.set("file", blob, f.name);
          form.set("expense_id", body.expense.id);
          form.set("doc_type", f.docType);
          form.set("origin", f.origin);
          await apiUpload("/api/documents", form, bearer);
        }
        record.status = "synced";
        record.syncedAt = new Date().toISOString();
        record.lastError = null;
        synced += 1;
        await update(record);
      } catch (err) {
        record.attempts += 1;
        const e = err as ApiError;
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429) {
          // permanent rejection - do not retry blindly; keep record + error
          record.status = "failed";
          record.lastError = e.message;
          failed += 1;
        } else {
          // network error - stays pending for retry
          record.status = "pending";
          record.lastError = e.message ?? "network error";
        }
        await update(record);
      }
    }
  } finally {
    syncing = false;
    emit();
  }
  return { synced, failed, pending: (await allQueued()).filter((r) => r.status === "pending").length };
}

export async function retryFailed(bearer?: string): Promise<void> {
  const records = await allQueued();
  for (const r of records.filter((x) => x.status === "failed")) {
    r.status = "pending";
    await update(r);
  }
  await syncQueue(bearer);
}

/* ---------------------------- change listeners ----------------------------- */

const listeners = new Set<(records: QueuedSubmission[]) => void>();
export function onQueueChange(fn: (records: QueuedSubmission[]) => void): () => void {
  listeners.add(fn);
  void allQueued().then(fn);
  return () => listeners.delete(fn);
}
function emit(): void {
  void allQueued().then((records) => listeners.forEach((fn) => fn(records)));
}

let wired = false;
export function wireGlobalSync(bearer?: string): void {
  if (wired || typeof window === "undefined") return;
  wired = true;
  window.addEventListener("online", () => void syncQueue(bearer));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void syncQueue(bearer);
  });
  setInterval(() => void syncQueue(bearer), 60000);
}
