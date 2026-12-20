import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Save,
  Upload,
} from 'lucide-react';
import type { AnalyzerFrameResult, ExerciseDefinition } from '../exercises/types';
import { saveSession } from '../storage/historyStore';
import { getPoseLandmarker, nextTimestampMs } from '../vision/poseEngine';
import { drawPoseOverlay } from '../vision/skeletonRenderer';
import { LandmarkSmoother } from '../vision/smoother';

interface VideoReviewStageProps {
  exercise: ExerciseDefinition;
  onSessionSaved: () => void;
}

interface RecordedFault {
  id: string;
  timeSec: number;
  code: string;
  label: string;
  severity: 'warning' | 'danger';
}

function formatSec(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  const tenths = Math.floor((s % 1) * 10);
  return `${mins}:${rem.toString().padStart(2, '0')}.${tenths}`;
}

export function VideoReviewStage({ exercise, onSessionSaved }: VideoReviewStageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const analyzerRef = useRef(exercise.createAnalyzer ? exercise.createAnalyzer() : null);
  const smootherRef = useRef(new LandmarkSmoother(0.45));
  const lastVideoTimeRef = useRef<number>(-1);
  const lastFaultTimeByCodeRef = useRef<Record<string, number>>({});
  const holdSecondsRef = useRef(0);
  const cleanRepsRef = useRef(0);
  const faultyRepsRef = useRef(0);

  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<0.25 | 0.5 | 1>(1);
  const [isLoadingModel, setIsLoadingModel] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  const [faults, setFaults] = useState<RecordedFault[]>([]);
  const [cleanReps, setCleanReps] = useState(0);
  const [faultyReps, setFaultyReps] = useState(0);
  const [holdSeconds, setHoldSeconds] = useState(0);
  const [frameResult, setFrameResult] = useState<AnalyzerFrameResult | null>(null);

  const resetAnalysis = useCallback(() => {
    analyzerRef.current?.reset();
    smootherRef.current.reset();
    lastVideoTimeRef.current = -1;
    lastFaultTimeByCodeRef.current = {};
    cleanRepsRef.current = 0;
    faultyRepsRef.current = 0;
    holdSecondsRef.current = 0;
    setCleanReps(0);
    setFaultyReps(0);
    setHoldSeconds(0);
    setFaults([]);
    setFrameResult(null);
    setSaveToast(null);
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx && canvasRef.current) {
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  }, []);

  useEffect(() => {
    analyzerRef.current = exercise.createAnalyzer ? exercise.createAnalyzer() : null;
    resetAnalysis();
  }, [exercise, resetAnalysis]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  const analyzeCurrentFrame = useCallback(async (recordEvents: boolean) => {
    const vid = videoRef.current;
    const cvs = canvasRef.current;
    const analyzer = analyzerRef.current;
    if (!vid || !cvs || !analyzer || vid.readyState < 2 || vid.videoWidth === 0) return;

    if (cvs.width !== vid.videoWidth || cvs.height !== vid.videoHeight) {
      cvs.width = vid.videoWidth;
      cvs.height = vid.videoHeight;
    }

    const landmarker = await getPoseLandmarker();
    const rawMs = vid.currentTime * 1000;
    const dtSec =
      lastVideoTimeRef.current >= 0 && vid.currentTime > lastVideoTimeRef.current
        ? Math.min(0.25, vid.currentTime - lastVideoTimeRef.current)
        : 0.033;
    lastVideoTimeRef.current = vid.currentTime;

    const ts = nextTimestampMs(rawMs);
    const detection = landmarker.detectForVideo(vid, ts);
    const ctx = cvs.getContext('2d');

    if (detection.landmarks && detection.landmarks.length > 0) {
      const smoothed = smootherRef.current.smooth(detection.landmarks[0]);
      const res = analyzer.analyze(smoothed, dtSec);
      if (ctx) {
        drawPoseOverlay(ctx, cvs.width, cvs.height, smoothed, res, false);
      }
      setFrameResult(res);

      if (recordEvents) {
        if (res.repIncrement > 0) {
          if (res.cleanRep) {
            cleanRepsRef.current += res.repIncrement;
            setCleanReps(cleanRepsRef.current);
          } else {
            faultyRepsRef.current += res.repIncrement;
            setFaultyReps(faultyRepsRef.current);
          }
        }
        if (res.holdActive) {
          holdSecondsRef.current += dtSec;
          setHoldSeconds(holdSecondsRef.current);
        }
        if (res.issues.length > 0) {
          const top = res.issues.find((i) => i.severity === 'danger') ?? res.issues[0];
          const prevTime = lastFaultTimeByCodeRef.current[top.code] ?? -999;
          if (vid.currentTime - prevTime >= 1.5) {
            lastFaultTimeByCodeRef.current[top.code] = vid.currentTime;
            setFaults((prev) => [
              ...prev,
              {
                id: `${top.code}-${vid.currentTime.toFixed(2)}`,
                timeSec: vid.currentTime,
                code: top.code,
                label: top.label,
                severity: top.severity,
              },
            ]);
          }
        }
      }
    } else if (ctx) {
      ctx.clearRect(0, 0, cvs.width, cvs.height);
    }
  }, []);

  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      const vid = videoRef.current;
      if (!vid || vid.paused || vid.ended) {
        setIsPlaying(false);
        return;
      }
      setCurrentTime(vid.currentTime);
      void analyzeCurrentFrame(true);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, analyzeCurrentFrame]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMsg(null);
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    resetAnalysis();

    const nextUrl = URL.createObjectURL(file);
    setVideoUrl(nextUrl);
    setFileName(file.name);
    setIsLoadingModel(true);
    try {
      await getPoseLandmarker();
    } catch {
      setErrorMsg('Không tải được mô hình MediaPipe Pose. Kiểm tra kết nối mạng và thử lại.');
    } finally {
      setIsLoadingModel(false);
    }
  };

  const togglePlay = async () => {
    const vid = videoRef.current;
    if (!vid || !videoUrl) return;
    if (vid.paused || vid.ended) {
      if (vid.ended) {
        vid.currentTime = 0;
        resetAnalysis();
      }
      vid.playbackRate = playbackRate;
      await vid.play();
      setIsPlaying(true);
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  };

  const changeRate = (rate: 0.25 | 0.5 | 1) => {
    setPlaybackRate(rate);
    if (videoRef.current) videoRef.current.playbackRate = rate;
  };

  const jumpToFault = (timeSec: number) => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.pause();
    setIsPlaying(false);
    smootherRef.current.reset();
    vid.currentTime = timeSec;
    setCurrentTime(timeSec);
  };

  const handleSave = () => {
    if (cleanRepsRef.current === 0 && faultyRepsRef.current === 0 && holdSecondsRef.current < 1 && faults.length === 0) {
      setSaveToast('Hãy bấm phát video để AI phân tích trước khi lưu.');
      setTimeout(() => setSaveToast(null), 2500);
      return;
    }
    const issuesSummary: Record<string, number> = {};
    for (const f of faults) {
      issuesSummary[f.label] = (issuesSummary[f.label] ?? 0) + 1;
    }
    saveSession({
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      mode: 'video',
      cleanReps: cleanRepsRef.current,
      faultyReps: faultyRepsRef.current,
      holdSeconds: Math.round(holdSecondsRef.current),
      issuesSummary,
    });
    onSessionSaved();
    setSaveToast('Đã lưu kết quả phân tích video vào Lịch sử!');
    setTimeout(() => setSaveToast(null), 2500);
  };

  return (
    <div className="space-y-4">
      {/* Upload & Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,video/*"
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400"
        >
          <Upload className="h-4 w-4" />
          Chọn video tập (.mp4 / .mov)
        </button>

        {videoUrl && (
          <>
            <button
              onClick={togglePlay}
              disabled={isLoadingModel}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {isLoadingModel ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              {isPlaying ? 'Tạm dừng' : 'Phát & chấm lỗi'}
            </button>

            <div className="inline-flex overflow-hidden rounded-xl border border-slate-700 bg-slate-900">
              {([0.25, 0.5, 1] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => changeRate(r)}
                  className={`px-3 py-2 text-xs font-semibold transition ${
                    playbackRate === r
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {r}x
                </button>
              ))}
            </div>

            <button
              onClick={() => {
                if (videoRef.current) {
                  videoRef.current.pause();
                  videoRef.current.currentTime = 0;
                  setCurrentTime(0);
                }
                setIsPlaying(false);
                resetAnalysis();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-slate-200 hover:bg-slate-700"
            >
              <RotateCcw className="h-4 w-4" />
              Chấm lại
            </button>

            <button
              onClick={handleSave}
              className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-sm font-semibold text-emerald-300 hover:bg-emerald-500/25"
            >
              <Save className="h-4 w-4" />
              Lưu kết quả
            </button>
          </>
        )}
      </div>

      {fileName && <p className="text-xs text-slate-400">Đang mở: {fileName}</p>}

      {saveToast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-sm text-emerald-200">
          {saveToast}
        </div>
      )}

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-red-500/50 bg-red-950/50 p-3 text-sm text-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Video Player + Canvas */}
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-950 sm:aspect-video">
        {videoUrl ? (
          <>
            <video
              ref={videoRef}
              src={videoUrl}
              playsInline
              muted
              onLoadedMetadata={(e) => {
                setDuration(e.currentTarget.duration || 0);
                e.currentTarget.playbackRate = playbackRate;
              }}
              onSeeked={() => {
                void analyzeCurrentFrame(false);
              }}
              onEnded={() => setIsPlaying(false)}
              className="h-full w-full object-contain bg-black"
            />
            <canvas
              ref={canvasRef}
              className="pointer-events-none absolute inset-0 h-full w-full object-contain"
            />
            {frameResult && frameResult.issues.length > 0 && (
              <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
                <div className="rounded-xl border border-red-400/80 bg-red-600/90 px-4 py-2 text-sm font-bold text-white shadow-lg">
                  {frameResult.issues[0].label}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <Upload className="mb-3 h-10 w-10 text-sky-400" />
            <p className="max-w-md text-base font-semibold text-slate-100">
              Tải video tập quay góc ngang 90° để tua chậm chấm lỗi từng giây
            </p>
            <p className="mt-2 max-w-md text-sm text-slate-400">
              Toàn bộ quá trình đọc video diễn ra trên trình duyệt, không tải file ra ngoài.
            </p>
          </div>
        )}
      </div>

      {/* Interactive Error Timeline */}
      {videoUrl && duration > 0 && (
        <div className="space-y-2 rounded-2xl border border-slate-700/80 bg-slate-900/80 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Timeline lỗi ({faults.length} điểm)</span>
            <span className="tabular-nums">
              {formatSec(currentTime)} / {formatSec(duration)}
            </span>
          </div>

          <div
            className="relative h-6 w-full cursor-pointer overflow-hidden rounded-lg bg-slate-800"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              jumpToFault(ratio * duration);
            }}
          >
            {/* Progress fill */}
            <div
              className="absolute inset-y-0 left-0 bg-emerald-500/30"
              style={{ width: `${(currentTime / duration) * 100}%` }}
            />
            {/* Fault markers */}
            {faults.map((f) => (
              <button
                key={f.id}
                type="button"
                title={`${formatSec(f.timeSec)} — ${f.label}`}
                onClick={(ev) => {
                  ev.stopPropagation();
                  jumpToFault(f.timeSec);
                }}
                className={`absolute top-0 bottom-0 w-1.5 -translate-x-1/2 ${
                  f.severity === 'danger' ? 'bg-red-500' : 'bg-amber-400'
                }`}
                style={{ left: `${(f.timeSec / duration) * 100}%` }}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-300">
            {exercise.targetUnit === 'seconds' ? (
              <span>
                Giữ chuẩn: <strong className="text-emerald-400">{holdSeconds.toFixed(1)}s</strong>
              </span>
            ) : (
              <>
                <span>
                  Rep chuẩn: <strong className="text-emerald-400">{cleanReps}</strong>
                </span>
                <span>
                  Rep lỗi: <strong className="text-red-400">{faultyReps}</strong>
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Fault List */}
      {faults.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-slate-700/80 bg-slate-900/80 p-4">
          <h3 className="text-sm font-semibold text-slate-200">
            Danh sách lỗi phát hiện (bấm để tua tới đúng giây)
          </h3>
          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {faults.map((f) => (
              <button
                key={f.id}
                onClick={() => jumpToFault(f.timeSec)}
                className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-left text-sm transition hover:border-slate-600"
              >
                <span className="flex items-center gap-2">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      f.severity === 'danger' ? 'bg-red-500' : 'bg-amber-400'
                    }`}
                  />
                  <span className="font-medium text-slate-100">{f.label}</span>
                </span>
                <span className="tabular-nums font-mono text-xs text-sky-300">
                  {formatSec(f.timeSec)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
