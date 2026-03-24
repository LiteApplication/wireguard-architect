import type { NetworkSnapshot } from "../types/network";

const BACKUP_STORAGE_KEY = "wg_architect_backup_history";
const DEFAULT_LIMIT = 30;
const DEFAULT_MIN_INTERVAL_MS = 15000;

export interface BackupEntry {
  id: string;
  savedAt: string;
  snapshot: NetworkSnapshot;
}

function randomId(): string {
  return Math.random().toString(36).slice(2, 11);
}

export function loadBackupHistory(): BackupEntry[] {
  try {
    const raw = localStorage.getItem(BACKUP_STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter((item) => item?.id && item?.savedAt && item?.snapshot);
  } catch (_error) {
    return [];
  }
}

export function appendBackupSnapshot(
  snapshot: NetworkSnapshot,
  limit = DEFAULT_LIMIT,
  minIntervalMs = DEFAULT_MIN_INTERVAL_MS,
): void {
  const current = loadBackupHistory();
  const now = Date.now();
  const payload = JSON.stringify(snapshot);

  if (current.length > 0) {
    const latest = current[0];
    const latestPayload = JSON.stringify(latest.snapshot);
    const elapsed = now - new Date(latest.savedAt).getTime();

    if (latestPayload === payload || elapsed < minIntervalMs) {
      return;
    }
  }

  const next: BackupEntry[] = [
    {
      id: randomId(),
      savedAt: new Date(now).toISOString(),
      snapshot,
    },
    ...current,
  ].slice(0, limit);

  localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(next));
}
