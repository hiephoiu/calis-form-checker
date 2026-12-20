import { useCallback, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Clock,
  Film,
  History,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { feedbackAudio, type AudioMode } from './audio/feedbackEngine';
import { CameraStage } from './components/CameraStage';
import { GuidedTimerStage } from './components/GuidedTimerStage';
import { HistoryView } from './components/HistoryView';
import { VideoReviewStage } from './components/VideoReviewStage';
import {
  AI_EXERCISES,
  EXERCISE_REGISTRY,
  TIMER_EXERCISES,
  getExerciseById,
} from './exercises/registry';
import { loadHistory, type WorkoutSessionRecord } from './storage/historyStore';

type MainTab = 'train' | 'history';
type AiSubMode = 'camera' | 'video';
type EquipmentFilter = 'all' | 'bodyweight';

export default function App() {
  const [tab, setTab] = useState<MainTab>('train');
  const [selectedId, setSelectedId] = useState<string>(AI_EXERCISES[0].id);
  const [equipmentFilter, setEquipmentFilter] = useState<EquipmentFilter>('all');
  const [aiMode, setAiMode] = useState<AiSubMode>('camera');
  const [audioMode, setAudioMode] = useState<AudioMode>('voice-beep');
  const [history, setHistory] = useState<WorkoutSessionRecord[]>(() => loadHistory());

  const selectedExercise = getExerciseById(selectedId);
  const bodyweightCount = EXERCISE_REGISTRY.filter((ex) => ex.equipment === 'bodyweight').length;

  const visibleAiExercises =
    equipmentFilter === 'bodyweight'
      ? AI_EXERCISES.filter((ex) => ex.equipment === 'bodyweight')
      : AI_EXERCISES;
  const visibleTimerExercises =
    equipmentFilter === 'bodyweight'
      ? TIMER_EXERCISES.filter((ex) => ex.equipment === 'bodyweight')
      : TIMER_EXERCISES;

  const handleFilterChange = (next: EquipmentFilter) => {
    setEquipmentFilter(next);
    if (next === 'bodyweight' && selectedExercise.equipment === 'bar') {
      const fallback = AI_EXERCISES.find((ex) => ex.id === 'squat') ?? AI_EXERCISES[0];
      setSelectedId(fallback.id);
    }
  };

  const handleAudioChange = useCallback((mode: AudioMode) => {
    feedbackAudio.setMode(mode);
    setAudioMode(mode);
  }, []);

  const refreshHistory = useCallback(() => {
    setHistory(loadHistory());
  }, []);

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#0B1120]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight text-white sm:text-lg">
                SpineGuard Calis
              </h1>
              <p className="text-[11px] font-medium text-emerald-300/90">
                Chế độ bảo vệ L4-L5 / L5-S1
              </p>
            </div>
          </div>

          <nav className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-1">
            <button
              onClick={() => setTab('train')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                tab === 'train'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Camera className="h-4 w-4" />
              Tập luyện
            </button>
            <button
              onClick={() => {
                refreshHistory();
                setTab('history');
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                tab === 'history'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <History className="h-4 w-4" />
              Lịch sử
              {history.length > 0 && (
                <span
                  className={`rounded-full px-1.5 text-[10px] ${
                    tab === 'history'
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {history.length}
                </span>
              )}
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-5 pb-12">
        {tab === 'history' ? (
          <HistoryView records={history} onRefresh={refreshHistory} />
        ) : (
          <>
            {/* Exercise Selector */}
            <section className="space-y-3">
              {/* Equipment Filter */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-1">
                  <button
                    onClick={() => handleFilterChange('all')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      equipmentFilter === 'all'
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Tất cả ({EXERCISE_REGISTRY.length} bài)
                  </button>
                  <button
                    onClick={() => handleFilterChange('bodyweight')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      equipmentFilter === 'bodyweight'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Không dụng cụ ({bodyweightCount} bài)
                  </button>
                </div>
                {equipmentFilter === 'bodyweight' && (
                  <span className="text-xs text-emerald-300/90">
                    Đã ẩn bài cần xà đơn (Chin-up, Dead Hang)
                  </span>
                )}
              </div>

              <div>
                <div className="mb-2 flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-emerald-400" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    AI Camera kiểm tra form ({visibleAiExercises.length} bài)
                  </h2>
                </div>
                <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 sm:overflow-visible lg:grid-cols-5">
                  {visibleAiExercises.map((ex) => {
                    const active = ex.id === selectedExercise.id;
                    return (
                      <button
                        key={ex.id}
                        onClick={() => setSelectedId(ex.id)}
                        className={`shrink-0 rounded-xl border px-3 py-2.5 text-left transition sm:shrink ${
                          active
                            ? 'border-emerald-400/80 bg-emerald-500/15 text-white'
                            : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:bg-slate-900'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold leading-snug">{ex.englishName}</span>
                          {ex.equipment === 'bar' && (
                            <span className="rounded bg-slate-800 px-1 py-0.5 text-[9px] font-medium text-slate-400">
                              Xà
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {ex.defaultSets}×{ex.defaultTarget}
                          {ex.targetUnit === 'seconds' ? 's' : ''}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center gap-2">
                  <Clock className="h-4 w-4 text-sky-400" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Timer phục hồi ({visibleTimerExercises.length} bài — dễ sai nếu dùng camera 2D)
                  </h2>
                </div>
                <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 sm:overflow-visible lg:grid-cols-5">
                  {visibleTimerExercises.map((ex) => {
                    const active = ex.id === selectedExercise.id;
                    return (
                      <button
                        key={ex.id}
                        onClick={() => setSelectedId(ex.id)}
                        className={`shrink-0 rounded-xl border px-3 py-2 text-left transition sm:shrink ${
                          active
                            ? 'border-sky-400/80 bg-sky-500/15 text-white'
                            : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700 hover:bg-slate-900'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold leading-snug">{ex.englishName}</span>
                          {ex.equipment === 'bar' && (
                            <span className="rounded bg-slate-800 px-1 py-0.5 text-[9px] font-medium text-slate-400">
                              Xà
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {ex.defaultTarget >= 60
                            ? `${ex.defaultTarget / 60} phút`
                            : `${ex.defaultTarget}s`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Selected Exercise Header & Mode Switch */}
            <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-white">{selectedExercise.name}</h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Góc đặt máy: <span className="text-slate-200">{selectedExercise.cameraAngle}</span>
                  </p>
                </div>

                {selectedExercise.mode === 'ai-camera' && (
                  <div className="inline-flex rounded-xl border border-slate-700 bg-slate-950 p-1">
                    <button
                      onClick={() => setAiMode('camera')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        aiMode === 'camera'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Camera className="h-3.5 w-3.5" />
                      Camera trực tiếp
                    </button>
                    <button
                      onClick={() => setAiMode('video')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        aiMode === 'video'
                          ? 'bg-sky-500 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Film className="h-3.5 w-3.5" />
                      Tải video chấm lỗi
                    </button>
                  </div>
                )}
              </div>

              {/* Safety Banner */}
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-950/30 px-3.5 py-2.5 text-sm text-amber-100">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>{selectedExercise.l4l5Warning}</span>
              </div>

              {/* Active Stage */}
              {selectedExercise.mode === 'ai-camera' ? (
                aiMode === 'camera' ? (
                  <CameraStage
                    exercise={selectedExercise}
                    audioMode={audioMode}
                    onAudioModeChange={handleAudioChange}
                    onSessionSaved={refreshHistory}
                  />
                ) : (
                  <VideoReviewStage
                    exercise={selectedExercise}
                    onSessionSaved={refreshHistory}
                  />
                )
              ) : (
                <GuidedTimerStage
                  exercise={selectedExercise}
                  onSessionSaved={refreshHistory}
                />
              )}
            </section>

            {/* Form Cues & Avoid */}
            <section className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <h3 className="mb-2.5 flex items-center gap-1.5 text-sm font-bold text-emerald-300">
                  <Check className="h-4 w-4" />
                  Kỹ thuật chuẩn
                </h3>
                <ul className="space-y-1.5 text-sm text-slate-300">
                  {selectedExercise.cues.map((c) => (
                    <li key={c} className="flex gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <h3 className="mb-2.5 flex items-center gap-1.5 text-sm font-bold text-red-300">
                  <AlertTriangle className="h-4 w-4" />
                  Cần tránh cho L4-L5
                </h3>
                <ul className="space-y-1.5 text-sm text-slate-300">
                  {selectedExercise.avoid.map((a) => (
                    <li key={a} className="flex gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-400" />
                      <span>{a}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            <footer className="rounded-2xl border border-slate-800/80 bg-slate-900/40 px-4 py-3 text-center text-xs text-slate-400">
              Dừng ngay bài tập nếu thấy tê chân trái hoặc tay trái tăng lên. Dữ liệu chỉ lưu cục bộ trên trình duyệt — mở rộng thêm bài mới tại{' '}
              <code className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200">
                src/exercises/registry.ts
              </code>
              .
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
