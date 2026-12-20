export type SessionSourceMode = 'camera' | 'video' | 'timer';

export interface WorkoutSessionRecord {
  id: string;
  timestamp: string; // ISO string
  exerciseId: string;
  exerciseName: string;
  mode: SessionSourceMode;
  cleanReps: number;
  faultyReps: number;
  holdSeconds: number;
  issuesSummary: Record<string, number>;
}

const STORAGE_KEY = 'calis_form_history_v1';

export function loadHistory(): WorkoutSessionRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidRecord);
  } catch {
    return [];
  }
}

export function saveSession(
  input: Omit<WorkoutSessionRecord, 'id' | 'timestamp'>
): WorkoutSessionRecord {
  const record: WorkoutSessionRecord = {
    ...input,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
  };
  const current = loadHistory();
  const next = [record, ...current].slice(0, 200);
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  return record;
}

export function clearHistory(): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(STORAGE_KEY);
  }
}

export function exportHistoryJson(): string {
  return JSON.stringify(loadHistory(), null, 2);
}

export function importHistoryJson(raw: string): { ok: true; count: number } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { ok: false, error: 'File JSON không đúng định dạng mảng lịch sử.' };
    }
    const valid = parsed.filter(isValidRecord);
    if (valid.length === 0 && parsed.length > 0) {
      return { ok: false, error: 'Không tìm thấy bản ghi hợp lệ trong file JSON.' };
    }
    // Merge deduplicating by id
    const existing = loadHistory();
    const map = new Map<string, WorkoutSessionRecord>();
    for (const r of [...valid, ...existing]) {
      map.set(r.id, r);
    }
    const merged = Array.from(map.values())
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 200);

    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    }
    return { ok: true, count: valid.length };
  } catch {
    return { ok: false, error: 'Không đọc được file JSON (cú pháp lỗi).' };
  }
}

function isValidRecord(v: unknown): v is WorkoutSessionRecord {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.timestamp === 'string' &&
    typeof r.exerciseId === 'string' &&
    typeof r.exerciseName === 'string' &&
    (r.mode === 'camera' || r.mode === 'video' || r.mode === 'timer') &&
    typeof r.cleanReps === 'number' &&
    typeof r.faultyReps === 'number' &&
    typeof r.holdSeconds === 'number' &&
    r.issuesSummary !== null &&
    typeof r.issuesSummary === 'object'
  );
}
