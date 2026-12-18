import { api, ApiError } from './api';
import { createId } from './id';
import {
  deleteExamDraft,
  getQueuedSubmissions,
  putQueuedSubmission,
  removeQueuedSubmission,
} from './indexedDb';
import { compressJsonPayload } from './wasm';
import type { QueuedSubmission, SubmissionResult } from '@/types';

const listeners = new Set<(count: number) => void>();
let lastCount = 0;
let flushing = false;

function notify(count: number): void {
  lastCount = count;
  listeners.forEach((cb) => cb(count));
}

export function subscribeQueueCount(cb: (count: number) => void): () => void {
  listeners.add(cb);
  cb(lastCount);
  refreshQueueCount();
  return () => {
    listeners.delete(cb);
  };
}

export async function refreshQueueCount(): Promise<number> {
  const items = await getQueuedSubmissions();
  notify(items.length);
  return items.length;
}

export async function enqueueOfflineSubmission(
  shareCode: string,
  studentName: string,
  payload: unknown
): Promise<QueuedSubmission> {
  const raw = JSON.stringify(payload);
  const compressed = await compressJsonPayload(raw);
  const item: QueuedSubmission = {
    id: createId('qsub'),
    share_code: shareCode.toUpperCase(),
    payload_json: compressed.minified,
    original_bytes: compressed.original_bytes,
    compressed_bytes: compressed.minified_bytes,
    student_name: studentName,
    created_at: Date.now(),
    retry_count: 0,
  };
  await putQueuedSubmission(item);
  await refreshQueueCount();

  // Attempt Background Sync registration if supported
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const syncReg = reg as ServiceWorkerRegistration & {
        sync?: { register: (tag: string) => Promise<void> };
      };
      if (syncReg.sync) {
        await syncReg.sync.register('sync-exam-submissions');
      }
    } catch {
      // Fallback: flushed on 'online' event / app load
    }
  }
  return item;
}

export async function flushSubmissionQueue(
  onSynced?: (item: QueuedSubmission, res: SubmissionResult) => void
): Promise<{ synced: number; failed: number; remaining: number }> {
  if (flushing || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    const rem = await refreshQueueCount();
    return { synced: 0, failed: 0, remaining: rem };
  }
  flushing = true;
  let synced = 0;
  let failed = 0;

  try {
    const items = await getQueuedSubmissions();
    for (const item of items) {
      try {
        const body = JSON.parse(item.payload_json);
        const res = await api.post<SubmissionResult>(
          `/api/public/exams/${item.share_code}/submit`,
          body
        );
        await removeQueuedSubmission(item.id);
        await deleteExamDraft(item.share_code);
        synced++;
        onSynced?.(item, res);
      } catch (err) {
        // Non-network 4xx validation/duplicate errors shouldn't loop forever
        if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
          await removeQueuedSubmission(item.id);
          failed++;
        } else {
          await putQueuedSubmission({
            ...item,
            retry_count: item.retry_count + 1,
            last_error: err instanceof Error ? err.message : 'Network error',
          });
          failed++;
        }
      }
    }
  } finally {
    flushing = false;
  }

  const remaining = await refreshQueueCount();
  return { synced, failed, remaining };
}
