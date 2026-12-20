import { useCallback, useEffect, useRef, useState } from 'react';
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import {
  AlertTriangle,
  Bell,
  Camera,
  CameraOff,
  CheckCircle2,
  FlipHorizontal,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { feedbackAudio, type AudioMode } from '../audio/feedbackEngine';
import type { AnalyzerFrameResult, ExerciseDefinition } from '../exercises/types';
import { saveSession } from '../storage/historyStore';
import { getPoseLandmarker, nextTimestampMs } from '../vision/poseEngine';
import { drawPoseOverlay } from '../vision/skeletonRenderer';
import { LandmarkSmoother } from '../vision/smoother';

interface CameraStageProps {
  exercise: ExerciseDefinition;
  audioMode: AudioMode;
  onAudioModeChange: (mode: AudioMode) => void;
  onSessionSaved: () => void;
}

type AiState = 'idle' | 'loading' | 'ready' | 'error';

const STATUS_BADGE = {
  idle: { text: 'Chưa bật', cls: 'bg-slate-800/90 text-slate-300 border-slate-600' },
  setup: { text: 'Căn góc máy', cls: 'bg-sky-500/20 text-sky-200 border-sky-400/50' },
  good: { text: 'FORM CHUẨN', cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/60' },
  warning: { text: 'CHÚ Ý', cls: 'bg-amber-500/25 text-amber-200 border-amber-400/70' },
  danger: { text: 'SAI FORM L4-L5', cls: 'bg-red-600/30 text-red-100 border-red-400/80' },
} as const;

function formatRawError(err: unknown): string {
  if (err instanceof DOMException) return `${err.name}: ${err.message}`;
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  return String(err);
}

export function CameraStage({
  exercise,
  audioMode,
  onAudioModeChange,
  onSessionSaved,
}: CameraStageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const sessionTokenRef = useRef(0);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);

  const analyzerRef = useRef(exercise.createAnalyzer ? exercise.createAnalyzer() : null);
  const smootherRef = useRef(new LandmarkSmoother(0.45));
  const facingModeRef = useRef<'user' | 'environment'>('user');

  const cleanRepsRef = useRef(0);
  const faultyRepsRef = useRef(0);
  const holdSecondsRef = useRef(0);
  const issuesSummaryRef = useRef<Record<string, number>>({});
  const lastCountedIssueCodeRef = useRef<string | null>(null);
  const lastIssueCountMsRef = useRef(0);

  const [isCameraOn, setIsCameraOn] = useState(false);
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [aiState, setAiState] = useState<AiState>('idle');
  const [aiError, setAiError] = useState<string | null>(null);

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  const [cleanReps, setCleanReps] = useState(0);
  const [faultyReps, setFaultyReps] = useState(0);
  const [holdSeconds, setHoldSeconds] = useState(0);
  const [faultCount, setFaultCount] = useState(0);
  const [frameResult, setFrameResult] = useState<AnalyzerFrameResult>({
    status: 'idle',
    primaryMetric: { label: 'Chỉ số', value: '--' },
    angles: [],
    issues: [],
    repIncrement: 0,
    cleanRep: false,
    holdActive: false,
    phase: 'Chưa bắt đầu',
    visibilityOk: false,
  });

  const resetCounters = useCallback(() => {
    analyzerRef.current?.reset();
    smootherRef.current.reset();
    feedbackAudio.resetTracking();
    cleanRepsRef.current = 0;
    faultyRepsRef.current = 0;
    holdSecondsRef.current = 0;
    issuesSummaryRef.current = {};
    lastCountedIssueCodeRef.current = null;
    lastIssueCountMsRef.current = 0;
    setCleanReps(0);
    setFaultyReps(0);
    setHoldSeconds(0);
    setFaultCount(0);
    setSaveToast(null);
  }, []);

  const stopCamera = useCallback((resetLoading = true) => {
    sessionTokenRef.current += 1;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx && canvasRef.current) {
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
    feedbackAudio.stopSpeech();
    feedbackAudio.resetTracking();
    setIsCameraOn(false);
    setAiState('idle');
    setAiError(null);
    if (resetLoading) {
      setIsCameraStarting(false);
    }
  }, []);

  // Reset analyzer only when exercise changes (NOT when camera starts/stops)
  useEffect(() => {
    analyzerRef.current = exercise.createAnalyzer ? exercise.createAnalyzer() : null;
    resetCounters();
    setFrameResult({
      status: streamRef.current ? 'setup' : 'idle',
      primaryMetric: { label: 'Chỉ số', value: '--' },
      angles: [],
      issues: [],
      repIncrement: 0,
      cleanRep: false,
      holdActive: false,
      phase: streamRef.current ? 'Căn góc máy' : 'Chưa bắt đầu',
      visibilityOk: false,
    });
  }, [exercise, resetCounters]);

  // Cleanup camera on unmount
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startPoseLoop = useCallback((token: number, landmarker: PoseLandmarker) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastFrameTimeRef.current = performance.now();

    const loop = (now: number) => {
      if (token !== sessionTokenRef.current) return;
      const vid = videoRef.current;
      const cvs = canvasRef.current;
      const analyzer = analyzerRef.current;
      if (!vid || !cvs || !streamRef.current) return;

      if (vid.readyState >= 2 && vid.videoWidth > 0 && analyzer) {
        if (cvs.width !== vid.videoWidth || cvs.height !== vid.videoHeight) {
          cvs.width = vid.videoWidth;
          cvs.height = vid.videoHeight;
        }
        const dtSec = Math.min(0.25, Math.max(0.001, (now - lastFrameTimeRef.current) / 1000));
        lastFrameTimeRef.current = now;

        try {
          const ts = nextTimestampMs(now);
          const detection = landmarker.detectForVideo(vid, ts);
          const ctx = cvs.getContext('2d');

          if (detection.landmarks && detection.landmarks.length > 0) {
            const smoothed = smootherRef.current.smooth(detection.landmarks[0]);
            const result = analyzer.analyze(smoothed, dtSec);
            const mirrored = facingModeRef.current === 'user';

            if (ctx) {
              drawPoseOverlay(ctx, cvs.width, cvs.height, smoothed, result, mirrored);
            }

            if (result.repIncrement > 0) {
              if (result.cleanRep) {
                cleanRepsRef.current += result.repIncrement;
                setCleanReps(cleanRepsRef.current);
                feedbackAudio.playRepChime(true);
              } else {
                faultyRepsRef.current += result.repIncrement;
                setFaultyReps(faultyRepsRef.current);
                feedbackAudio.playRepChime(false);
              }
            }

            if (result.holdActive) {
              holdSecondsRef.current += dtSec;
              setHoldSeconds(holdSecondsRef.current);
            }

            if (result.issues.length > 0) {
              const top = result.issues.find((i) => i.severity === 'danger') ?? result.issues[0];
              if (
                lastCountedIssueCodeRef.current !== top.code ||
                now - lastIssueCountMsRef.current > 2500
              ) {
                issuesSummaryRef.current[top.label] =
                  (issuesSummaryRef.current[top.label] ?? 0) + 1;
                setFaultCount(
                  Object.values(issuesSummaryRef.current).reduce((a, b) => a + b, 0)
                );
                lastCountedIssueCodeRef.current = top.code;
                lastIssueCountMsRef.current = now;
              }
            } else {
              lastCountedIssueCodeRef.current = null;
            }

            feedbackAudio.processIssues(result.issues, now);
            setFrameResult(result);
          } else {
            if (ctx) ctx.clearRect(0, 0, cvs.width, cvs.height);
            feedbackAudio.processIssues([], now);
            setFrameResult((prev) => ({
              ...prev,
              status: 'setup',
              visibilityOk: false,
              issues: [],
              setupHint: 'Không thấy người trong khung hình. Lùi lại ~2m và đảm bảo đủ ánh sáng.',
            }));
          }
        } catch (err) {
          console.warn('Pose detection frame error:', err);
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
  }, []);

  const initAiInBackground = useCallback(
    async (token: number) => {
      setAiState('loading');
      setAiError(null);
      try {
        const landmarker = await getPoseLandmarker();
        if (token !== sessionTokenRef.current || !streamRef.current) return;
        landmarkerRef.current = landmarker;
        setAiState('ready');
        startPoseLoop(token, landmarker);
      } catch (err) {
        if (token !== sessionTokenRef.current) return;
        setAiState('error');
        setAiError(formatRawError(err));
      }
    },
    [startPoseLoop]
  );

  const startCamera = useCallback(
    async (mode: 'user' | 'environment' = facingMode, deviceId = selectedDeviceId) => {
      feedbackAudio.unlockAudio();
      stopCamera(false);
      const token = sessionTokenRef.current;

      setErrorMsg(null);
      setErrorDetail(null);
      setIsCameraStarting(true);

      const isLocalhost =
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname === '[::1]';
      if (!window.isSecureContext && !isLocalhost) {
        setIsCameraStarting(false);
        setErrorMsg(
          'Trình duyệt chặn camera trên đường dẫn HTTP không bảo mật. Hãy mở app qua HTTPS (Vercel / Cloudflare Pages / GitHub Pages) hoặc localhost trên MacBook.'
        );
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setIsCameraStarting(false);
        setErrorMsg('Trình duyệt hiện tại không hỗ trợ truy cập camera.');
        return;
      }

      try {
        let stream: MediaStream;
        const preferredConstraints: MediaStreamConstraints = {
          video: deviceId
            ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { facingMode: { ideal: mode }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        };

        try {
          stream = await navigator.mediaDevices.getUserMedia(preferredConstraints);
        } catch (firstErr) {
          if (
            firstErr instanceof DOMException &&
            (firstErr.name === 'OverconstrainedError' || firstErr.name === 'NotFoundError')
          ) {
            stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          } else {
            throw firstErr;
          }
        }

        if (token !== sessionTokenRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const video = videoRef.current;
        if (!video) {
          stream.getTracks().forEach((t) => t.stop());
          setIsCameraStarting(false);
          return;
        }

        streamRef.current = stream;
        video.srcObject = stream;
        await video.play();

        facingModeRef.current = mode;
        setFacingMode(mode);
        setIsCameraOn(true);
        setIsCameraStarting(false);
        setFrameResult((prev) => ({
          ...prev,
          status: 'setup',
          phase: 'Đang mở AI',
          setupHint: 'Camera đã bật. Đang khởi động AI Pose...',
        }));

        // Populate camera dropdown (useful on macOS with Continuity Camera / OBS / FaceTime)
        if (navigator.mediaDevices.enumerateDevices) {
          navigator.mediaDevices
            .enumerateDevices()
            .then((devices) => {
              if (token !== sessionTokenRef.current) return;
              const vids = devices.filter((d) => d.kind === 'videoinput');
              setCameras(vids);
              if (!deviceId) {
                const activeTrack = stream.getVideoTracks()[0];
                const activeId = activeTrack?.getSettings?.().deviceId;
                if (activeId) setSelectedDeviceId(activeId);
              }
            })
            .catch(() => {
              // Ignore enumeration errors
            });
        }

        // Start AI model loading in background so live video shows immediately
        if (landmarkerRef.current) {
          setAiState('ready');
          startPoseLoop(token, landmarkerRef.current);
        } else {
          void initAiInBackground(token);
        }
      } catch (err) {
        if (token !== sessionTokenRef.current) return;
        setIsCameraStarting(false);
        const raw = formatRawError(err);
        setErrorDetail(raw);

        if (err instanceof DOMException && err.name === 'NotAllowedError') {
          setErrorMsg(
            'Chưa được cấp quyền camera. Trên Brave/Chrome, bấm biểu tượng khóa/cài đặt bên trái thanh địa chỉ localhost:5173 để cho phép Camera (và kiểm tra System Settings → Privacy & Security → Camera trên macOS).'
          );
        } else if (err instanceof DOMException && err.name === 'NotReadableError') {
          setErrorMsg(
            'Camera đang bị ứng dụng khác chiếm dụng hoặc không đọc được hình. Hãy tắt Zoom/Meet/Photo Booth hoặc đổi sang camera khác.'
          );
        } else if (err instanceof DOMException && err.name === 'NotFoundError') {
          setErrorMsg('Không tìm thấy thiết bị camera nào trên máy này.');
        } else {
          setErrorMsg('Không mở được camera. Xem mã lỗi chi tiết bên dưới để xử lý.');
        }
      }
    },
    [facingMode, initAiInBackground, selectedDeviceId, startPoseLoop, stopCamera]
  );

  const handleFlipCamera = () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    setSelectedDeviceId('');
    facingModeRef.current = next;
    if (isCameraOn) {
      void startCamera(next, '');
    } else {
      setFacingMode(next);
    }
  };

  const handleSelectDevice = (deviceId: string) => {
    setSelectedDeviceId(deviceId);
    if (isCameraOn) {
      void startCamera(facingMode, deviceId);
    }
  };

  const cycleAudioMode = () => {
    feedbackAudio.unlockAudio();
    const order: AudioMode[] = ['voice-beep', 'beep-only', 'muted'];
    const next = order[(order.indexOf(audioMode) + 1) % order.length];
    onAudioModeChange(next);
  };

  const handleSave = () => {
    if (cleanRepsRef.current === 0 && faultyRepsRef.current === 0 && holdSecondsRef.current < 1) {
      setSaveToast('Chưa có rep hoặc giây giữ nào để lưu.');
      setTimeout(() => setSaveToast(null), 2500);
      return;
    }
    saveSession({
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      mode: 'camera',
      cleanReps: cleanRepsRef.current,
      faultyReps: faultyRepsRef.current,
      holdSeconds: Math.round(holdSecondsRef.current),
      issuesSummary: { ...issuesSummaryRef.current },
    });
    onSessionSaved();
    setSaveToast('Đã lưu buổi tập vào Lịch sử!');
    setTimeout(() => setSaveToast(null), 2500);
  };

  const badge = STATUS_BADGE[frameResult.status];
  const primaryIssue =
    frameResult.issues.find((i) => i.severity === 'danger') ?? frameResult.issues[0];
  const audioLabel =
    audioMode === 'voice-beep'
      ? 'Giọng nói + Bíp'
      : audioMode === 'beep-only'
        ? 'Chỉ tiếng Bíp'
        : 'Tắt tiếng';
  const AudioIcon = audioMode === 'muted' ? VolumeX : audioMode === 'beep-only' ? Bell : Volume2;

  return (
    <div className="space-y-4">
      {/* Control Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        {!isCameraOn ? (
          <button
            onClick={() => void startCamera(facingMode, selectedDeviceId)}
            disabled={isCameraStarting}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-70"
          >
            {isCameraStarting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Camera className="h-4 w-4" />
            )}
            {isCameraStarting ? 'Đang mở camera...' : 'Bật camera'}
          </button>
        ) : (
          <button
            onClick={() => stopCamera(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-red-500/90 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500 active:scale-[0.98]"
          >
            <CameraOff className="h-4 w-4" />
            Tắt camera
          </button>
        )}

        <button
          onClick={handleFlipCamera}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-700"
        >
          <FlipHorizontal className="h-4 w-4" />
          {facingMode === 'user' ? 'Cam trước' : 'Cam sau'}
        </button>

        {cameras.length > 1 && (
          <select
            value={selectedDeviceId}
            onChange={(e) => handleSelectDevice(e.target.value)}
            aria-label="Chọn thiết bị camera"
            className="max-w-[200px] truncate rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2.5 text-sm font-medium text-slate-200 focus:border-emerald-400 focus:outline-none"
          >
            {cameras.map((cam, idx) => (
              <option key={cam.deviceId} value={cam.deviceId}>
                {cam.label || `Camera ${idx + 1}`}
              </option>
            ))}
          </select>
        )}

        <button
          onClick={cycleAudioMode}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-700"
        >
          <AudioIcon className="h-4 w-4 text-emerald-400" />
          {audioLabel}
        </button>

        <button
          onClick={resetCounters}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-700"
          title="Đặt lại bộ đếm"
        >
          <RotateCcw className="h-4 w-4" />
          Đếm lại
        </button>

        <button
          onClick={handleSave}
          className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-sm font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
        >
          <Save className="h-4 w-4" />
          Lưu hiệp
        </button>
      </div>

      {saveToast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-sm text-emerald-200">
          {saveToast}
        </div>
      )}

      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-500/50 bg-red-950/50 p-3.5 text-sm text-red-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
          <div className="space-y-1">
            <p>{errorMsg}</p>
            {errorDetail && (
              <p className="font-mono text-xs text-red-300/80">{errorDetail}</p>
            )}
          </div>
        </div>
      )}

      {isCameraOn && aiState === 'error' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/50 bg-amber-950/40 px-4 py-2.5 text-sm text-amber-100">
          <div className="min-w-0">
            <p className="font-semibold">Camera đã lên nhưng AI Pose chưa khởi động được.</p>
            {aiError && <p className="mt-0.5 break-all font-mono text-xs text-amber-200/80">{aiError}</p>}
          </div>
          <button
            onClick={() => void initAiInBackground(sessionTokenRef.current)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Thử lại AI
          </button>
        </div>
      )}

      {/* Video + Skeleton Stage */}
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-black sm:aspect-video">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`h-full w-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
        />
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />

        {/* Pre-start setup guide */}
        {!isCameraOn && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 p-6 text-center">
            {isCameraStarting ? (
              <>
                <Loader2 className="mb-3 h-10 w-10 animate-spin text-emerald-400" />
                <p className="text-base font-semibold text-slate-100">
                  Đang xin quyền và mở camera...
                </p>
                <p className="mt-2 text-sm text-slate-400">
                  Bấm <strong>Cho phép (Allow)</strong> nếu trình duyệt hỏi quyền Camera.
                </p>
              </>
            ) : (
              <>
                <Camera className="mb-3 h-10 w-10 text-emerald-400/90" />
                <p className="max-w-md text-base font-semibold text-slate-100">
                  Đặt điện thoại ngang hông (góc nghiêng 90°), cách ~2m để thấy toàn thân
                </p>
                <p className="mt-2 max-w-md text-sm text-slate-400">{exercise.l4l5Warning}</p>
                <p className="mt-3 rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs text-slate-400">
                  AI xử lý 100% trên thiết bị — video không gửi lên server
                </p>
              </>
            )}
          </div>
        )}

        {/* Top HUD overlay */}
        {isCameraOn && (
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 bg-gradient-to-b from-slate-950/85 to-transparent p-3 sm:p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold tracking-wide sm:text-sm ${badge.cls}`}
              >
                {frameResult.status === 'good' && <CheckCircle2 className="h-4 w-4" />}
                {(frameResult.status === 'danger' || frameResult.status === 'warning') && (
                  <AlertTriangle className="h-4 w-4" />
                )}
                {badge.text}
              </div>

              {aiState === 'loading' && (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/50 bg-slate-950/80 px-3 py-1 text-xs font-medium text-sky-200">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Đang khởi động AI Pose...
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-700/80 bg-slate-950/75 px-3 py-1.5 text-right backdrop-blur-sm">
              <div className="text-[11px] uppercase tracking-wide text-slate-400">
                {frameResult.primaryMetric.label}
              </div>
              <div className="tabular-nums text-lg font-bold text-white sm:text-xl">
                {frameResult.primaryMetric.value}
              </div>
            </div>
          </div>
        )}

        {/* Bottom alert / setup banner */}
        {isCameraOn && (primaryIssue || frameResult.setupHint) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3 sm:p-4">
            {primaryIssue ? (
              <div
                className={`rounded-xl border px-4 py-2.5 text-center text-sm font-bold shadow-lg sm:text-base ${
                  primaryIssue.severity === 'danger'
                    ? 'border-red-400/80 bg-red-600/90 text-white'
                    : 'border-amber-300/80 bg-amber-500/90 text-slate-950'
                }`}
              >
                {primaryIssue.label} — {primaryIssue.speech}!
              </div>
            ) : (
              <div className="rounded-xl border border-sky-400/50 bg-slate-900/90 px-4 py-2 text-center text-xs font-medium text-sky-200 sm:text-sm">
                {frameResult.setupHint}
              </div>
            )}
          </div>
        )}
      </div>

      {/* High-contrast metrics bar readable from 1.5–2m */}
      <div className="grid grid-cols-3 gap-3">
        {exercise.targetUnit === 'seconds' ? (
          <>
            <div className="col-span-2 rounded-2xl border border-slate-700/80 bg-slate-900/80 p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-slate-400">
                Giữ form chuẩn (tự dừng khi sai)
              </div>
              <div className="tabular-nums mt-1 text-4xl font-extrabold text-emerald-400">
                {holdSeconds.toFixed(1)}s
                <span className="ml-2 text-base font-normal text-slate-500">
                  / {exercise.defaultTarget}s
                </span>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-700/80 bg-slate-900/80 p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-slate-400">
                Số lần lệch
              </div>
              <div className="tabular-nums mt-1 text-4xl font-extrabold text-red-400">
                {faultCount}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="rounded-2xl border border-slate-700/80 bg-slate-900/80 p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-slate-400">
                Rep chuẩn
              </div>
              <div className="tabular-nums mt-1 text-4xl font-extrabold text-emerald-400">
                {cleanReps}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-700/80 bg-slate-900/80 p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-slate-400">
                Rep lỗi
              </div>
              <div className="tabular-nums mt-1 text-4xl font-extrabold text-red-400">
                {faultyReps}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-700/80 bg-slate-900/80 p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-slate-400">
                Mục tiêu
              </div>
              <div className="tabular-nums mt-1 text-2xl font-bold text-slate-200 sm:text-3xl">
                {exercise.defaultSets}×{exercise.defaultTarget}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
