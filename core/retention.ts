// Cleanup policy: tasks expire RETENTION_DAYS after their last activity. No platform code here.
import type { Files, Store } from "./ports.ts";

export const DEFAULT_RETENTION_DAYS = 30;

/** Unset means the default. "0" or anything invalid keeps tasks forever, so a typo never deletes data. */
export function retentionDays(value: string | undefined): number {
  if (value === undefined) return DEFAULT_RETENTION_DAYS;
  const days = /^\d+$/.test(value.trim()) ? Number(value) : 0;
  return days <= 36500 ? days : 0;
}

export async function cleanUp(store: Store, value: string | undefined, now = new Date(), files?: Files) {
  const days = retentionDays(value);
  const doneBefore = days > 0 ? new Date(now.getTime() - days * 86_400_000).toISOString() : null;
  // Uploads that were never attached to a task live one day.
  const gone = await store.listExpiredAttachments(doneBefore, new Date(now.getTime() - 86_400_000).toISOString());
  // Without file storage the records are kept, so nothing is orphaned in the bucket.
  if (files && gone.length) {
    await files.delete(gone);
    await store.deleteAttachments(gone);
  }
  await store.purge(doneBefore, now.toISOString());
}
