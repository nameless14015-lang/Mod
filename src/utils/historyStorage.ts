import type { ConversionJob, LocalHistoryItem } from '../types/mod.ts';

const HISTORY_STORAGE_KEY = 'onick_mod_converter_local_history_v1';
const MAX_HISTORY_ITEMS = 25;

export function loadLocalHistory(): LocalHistoryItem[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalHistoryItem[]) : [];
  } catch {
    return [];
  }
}

export function saveJobToLocalHistory(job: ConversionJob): LocalHistoryItem[] {
  const existing = loadLocalHistory().filter((item) => item.jobId !== job.jobId);
  const summary =
    job.status === 'succeeded'
      ? `Converted to ${job.targetVersion} (${job.targetLoader})`
      : job.compatibility?.summary || job.errorMessage || 'Conversion did not complete';

  const entry: LocalHistoryItem = {
    jobId: job.jobId,
    originalFileName: job.originalFileName,
    modName: job.inspection?.modName || null,
    sourceVersion: job.sourceVersion,
    sourceLoader: job.sourceLoader,
    targetVersion: job.targetVersion,
    targetLoader: job.targetLoader,
    status: job.status,
    outputFileName: job.result?.outputFileName,
    summary,
    createdAt: job.createdAt
  };

  const updated = [entry, ...existing].slice(0, MAX_HISTORY_ITEMS);
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}

export function clearLocalHistory(): void {
  try {
    window.localStorage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
