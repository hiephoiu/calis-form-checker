import { useEffect, useRef, useState } from 'react';
import { Info, Pause, Play, RotateCcw, Save } from 'lucide-react';
import { feedbackAudio } from '../audio/feedbackEngine';
import type { ExerciseDefinition } from '../exercises/types';
import { saveSession } from '../storage/historyStore';

interface GuidedTimerStageProps {
  exercise: ExerciseDefinition;
  onSessionSaved: () => void;
}

export function GuidedTimerStage({ exercise, onSessionSaved }: GuidedTimerStageProps) {
  const defaultHold = exercise.timerPreset?.holdSeconds ?? exercise.defaultTarget;
  const [targetSec, setTargetSec] = useState(defaultHold);
  const [remaining, setRemaining] = useState(defaultHold);
  const [running, setRunning] = useState(false);
  const [setsCompleted, setSetsCompleted] = useState(0);
  const [totalSecondsDone, setTotalSecondsDone] = useState(0);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  const lastTickRef = useRef<number | null>(null);

  useEffect(() => {
    const preset = exercise.timerPreset?.holdSeconds ?? exercise.defaultTarget;
    setTargetSec(preset);
    setRemaining(preset);
    setRunning(false);
    setSetsCompleted(0);
    setTotalSecondsDone(0);
    setSaveToast(null);
    lastTickRef.current = null;
  }, [exercise]);

  useEffect(() => {
    if (!running) return;
    lastTickRef.current = performance.now();

    const interval = window.setInterval(() => {
      const now = performance.now();
      const dt = lastTickRef.current ? (now - lastTickRef.current) / 1000 : 0.1;
      lastTickRef.current = now;

      setRemaining((prev) => {
        const next = prev - dt;
        if (next <= 0) {
          setRunning(false);
          setSetsCompleted((s) => s + 1);
          setTotalSecondsDone((t) => t + targetSec);
          feedbackAudio.playTimerDone();
          feedbackAudio.speak('Xong hiệp');
          return targetSec;
        }
        return next;
      });
    }, 100);

    return () => window.clearInterval(interval);
  }, [running, targetSec]);

  const handleToggle = () => {
    feedbackAudio.unlockAudio();
    setRunning((r) => !r);
  };

  const handleReset = () => {
    setRunning(false);
    setRemaining(targetSec);
  };

  const handleSave = () => {
    const elapsedCurrent = Math.max(0, Math.round(targetSec - remaining));
    const total = Math.round(totalSecondsDone + elapsedCurrent);
    if (total < 1 && setsCompleted === 0) {
      setSaveToast('Chưa có thời gian tập để lưu.');
      setTimeout(() => setSaveToast(null), 2500);
      return;
    }
    saveSession({
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      mode: 'timer',
      cleanReps: setsCompleted,
      faultyReps: 0,
      holdSeconds: total,
      issuesSummary: {},
    });
    onSessionSaved();
    setSaveToast('Đã lưu phiên tập vào Lịch sử!');
    setTimeout(() => setSaveToast(null), 2500);
  };

  const progress = Math.max(0, Math.min(1, 1 - remaining / Math.max(1, targetSec)));
  const displayMins = Math.floor(Math.ceil(remaining) / 60);
  const displaySecs = Math.ceil(remaining) % 60;

  return (
    <div className="space-y-4">
      {exercise.whyNoCamera && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-sky-500/35 bg-sky-950/35 p-4 text-sm text-sky-100">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-400" />
          <div>
            <p className="font-semibold text-sky-200">Vì sao bài này dùng Timer thay vì AI Camera?</p>
            <p className="mt-1 text-sky-200/85">{exercise.whyNoCamera}</p>
          </div>
        </div>
      )}

      {/* Main Countdown Card */}
      <div className="flex flex-col items-center rounded-2xl border border-slate-700/80 bg-slate-900/90 px-6 py-8 text-center">
        <div className="relative flex h-52 w-52 items-center justify-center">
          <svg className="h-full w-full -rotate-90" viewBox="0 0 120 120">
            <circle cx="60" cy="60" r="52" stroke="#1E293B" strokeWidth="8" fill="none" />
            <circle
              cx="60"
              cy="60"
              r="52"
              stroke="#10B981"
              strokeWidth="8"
              fill="none"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 52}
              strokeDashoffset={2 * Math.PI * 52 * (1 - progress)}
              className="transition-[stroke-dashoffset] duration-100"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="tabular-nums text-5xl font-extrabold text-white">
              {displayMins > 0
                ? `${displayMins}:${displaySecs.toString().padStart(2, '0')}`
                : `${displaySecs}s`}
            </span>
            <span className="mt-1 text-xs uppercase tracking-wider text-slate-400">
              {running ? 'Đang giữ...' : 'Sẵn sàng'}
            </span>
          </div>
        </div>

        {/* Duration Quick Selector */}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {[5, 10, 20, 30, 40, 60, 180].map((sec) => (
            <button
              key={sec}
              onClick={() => {
                setRunning(false);
                setTargetSec(sec);
                setRemaining(sec);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                targetSec === sec
                  ? 'bg-emerald-500 text-slate-950'
                  : 'border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {sec >= 60 ? `${sec / 60}p` : `${sec}s`}
            </button>
          ))}
        </div>

        {/* Controls */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={handleToggle}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
          >
            {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {running ? 'Tạm dừng' : 'Bắt đầu'}
          </button>

          <button
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm font-medium text-slate-200 hover:bg-slate-700"
          >
            <RotateCcw className="h-4 w-4" />
            Đặt lại
          </button>

          <button
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-sm font-semibold text-emerald-300 hover:bg-emerald-500/25"
          >
            <Save className="h-4 w-4" />
            Lưu hiệp
          </button>
        </div>

        {exercise.timerPreset?.cadenceHint && (
          <p className="mt-4 max-w-md text-sm text-slate-300">{exercise.timerPreset.cadenceHint}</p>
        )}

        <div className="mt-4 flex gap-6 text-xs text-slate-400">
          <span>
            Hiệp đã xong:{' '}
            <strong className="text-emerald-400">
              {setsCompleted}/{exercise.defaultSets}
            </strong>
          </span>
          <span>
            Tổng giữ: <strong className="text-slate-200">{Math.round(totalSecondsDone)}s</strong>
          </span>
        </div>

        {saveToast && (
          <div className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-sm text-emerald-200">
            {saveToast}
          </div>
        )}
      </div>
    </div>
  );
}
