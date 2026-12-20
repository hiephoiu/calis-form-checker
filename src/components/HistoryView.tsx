import { useRef, useState } from 'react';
import { Download, Trash2, Upload } from 'lucide-react';
import {
  clearHistory,
  exportHistoryJson,
  importHistoryJson,
  type WorkoutSessionRecord,
} from '../storage/historyStore';

interface HistoryViewProps {
  records: WorkoutSessionRecord[];
  onRefresh: () => void;
}

const MODE_LABEL = {
  camera: 'Camera AI',
  video: 'Video Review',
  timer: 'Timer',
} as const;

export function HistoryView({ records, onRefresh }: HistoryViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleExport = () => {
    const json = exportHistoryJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `spineguard-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importHistoryJson(text);
    if (res.ok) {
      setNotice({ type: 'ok', text: `Đã nhập ${res.count} buổi tập từ file JSON.` });
      onRefresh();
    } else {
      setNotice({ type: 'err', text: res.error });
    }
    e.target.value = '';
  };

  const handleClear = () => {
    if (!window.confirm('Xóa toàn bộ lịch sử tập luyện trên trình duyệt này?')) return;
    clearHistory();
    onRefresh();
    setNotice({ type: 'ok', text: 'Đã xóa lịch sử.' });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Lịch sử buổi tập ({records.length})</h2>
          <p className="text-xs text-slate-400">
            Lưu trữ cục bộ trên thiết bị (localStorage). Nên Export JSON định kỳ để sao lưu.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <Download className="h-4 w-4" />
            Export JSON
          </button>

          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImport}
            className="hidden"
          />
          <button
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <Upload className="h-4 w-4" />
            Import JSON
          </button>

          {records.length > 0 && (
            <button
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-950/40 px-3.5 py-2 text-xs font-semibold text-red-300 hover:bg-red-900/40"
            >
              <Trash2 className="h-4 w-4" />
              Xóa
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-sm ${
            notice.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
              : 'border-red-500/40 bg-red-950/40 text-red-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      {records.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
          Chưa có buổi tập nào được lưu. Hoàn thành một hiệp và bấm <strong>Lưu hiệp</strong> để ghi lại.
        </div>
      ) : (
        <div className="space-y-3">
          {records.map((r) => {
            const topIssues = Object.entries(r.issuesSummary).sort((a, b) => b[1] - a[1]);
            const dateStr = new Date(r.timestamp).toLocaleString('vi-VN', {
              day: '2-digit',
              month: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            });
            return (
              <div
                key={r.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-slate-100">{r.exerciseName}</h3>
                    <p className="text-xs text-slate-400">{dateStr}</p>
                  </div>
                  <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
                    {MODE_LABEL[r.mode]}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-4 text-sm">
                  {r.mode === 'timer' ? (
                    <>
                      <span className="text-slate-300">
                        Hiệp: <strong className="text-emerald-400">{r.cleanReps}</strong>
                      </span>
                      <span className="text-slate-300">
                        Tổng giữ: <strong className="text-sky-300">{r.holdSeconds}s</strong>
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-slate-300">
                        Rep chuẩn: <strong className="text-emerald-400">{r.cleanReps}</strong>
                      </span>
                      <span className="text-slate-300">
                        Rep lỗi: <strong className="text-red-400">{r.faultyReps}</strong>
                      </span>
                      {r.holdSeconds > 0 && (
                        <span className="text-slate-300">
                          Giữ chuẩn: <strong className="text-sky-300">{r.holdSeconds}s</strong>
                        </span>
                      )}
                    </>
                  )}
                </div>

                {topIssues.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {topIssues.map(([label, count]) => (
                      <span
                        key={label}
                        className="rounded-lg border border-red-500/30 bg-red-950/50 px-2 py-0.5 text-xs text-red-200"
                      >
                        {label} ×{count}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
