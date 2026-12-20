import { useCallback, useEffect, useRef, useState } from 'react';
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import {
  AlertTriangle,
  Bell,
  Camera,
  CameraOff,
  CheckCircle2,
  FlipHorizontal,
  HelpCircle,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Save,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { feedbackAudio, type AudioMode } from '../audio/feedbackEngine';
import type { AnalyzerFrameResult, ExerciseDefinition } from '../exercises/types';
import { saveSession } from '../storage/historyStore';
import { getPoseLandmarker, nextTimestampMs } from '../vision/poseEngine';
import { drawPoseOverlay } from '../vision/skeletonRenderer';
import { LandmarkSmoother } from '../vision/smoother';
import { PostureGuideSvg } from './PostureGuideSvg';

interface CameraStageProps {
  exercise: ExerciseDefinition;
  audioMode: AudioMode;
  onAudioModeChange: (mode: AudioMode) => void;
  onSessionSaved: () => void;
}

type AiState = 'idle' | 'loading' | 'ready' | 'error';

const STATUS_BADGE = {
  idle: { text: 'Chưa bật', cls: 'bg-slate-800/90 text-slate-300 border-slate-600' },
  setup: { text: 'Căn góc máy', cls: 'bg-sky-500/25 text-sky-100 border-sky-400/60' },
  good: { text: 'FORM CHUẨN', cls: 'bg-emerald-500/30 text-emerald-100 border-emerald-400/80' },
  warning: { text: 'CHÚ Ý', cls: 'bg-amber-500/30 text-amber-100 border-amber-400/80' },
  danger: { text: 'SAI FORM L4-L5', cls: 'bg-red-600/40 text-red-50 border-red-400/90' },
} as const;

const PERIMETER_RING = {
  idle: 'ring-0',
  setup: 'ring-4 ring-inset ring-sky-400/50',
  good: 'ring-4 ring-inset ring-emerald-400/70',
  warning: 'ring-4 ring-inset ring-amber-400/85',
  danger: 'ring-[6px] ring-inset ring-red-500/95',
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
  const exerciseRef = useRef(exercise);
  exerciseRef.current = exercise;

  const cleanRepsRef = useRef(0);
  const faultyRepsRef = useRef(0);
  const holdSecondsRef = useRef(0);
  const lastMilestoneSecRef = useRef(0);
  const issuesSummaryRef = useRef<Record<string, number>>({});
  const lastCountedIssueCodeRef = useRef<string | null>(null);
  const lastIssueCountMsRef = useRef(0);
  const announcedStartTokenRef = useRef(-1);
  const coachingHideTimerRef = useRef<number | null>(null);
  const wasInFrameRef = useRef(false);
  const inFrameSinceMsRef = useRef<number | null>(null);
  const outOfFrameSinceMsRef = useRef<number | null>(null);

  const [isCameraOn, setIsCameraOn] = useState(false);
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [fitMode, setFitMode] = useState<'contain' | 'cover'>('contain');
  const [aiState, setAiState] = useState<AiState>('idle');
  const [aiError, setAiError] = useState<string | null>(null);

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [coachingBanner, setCoachingBanner] = useState<string | null>(null);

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
    repProgress: 0,
  });

  // Lock body scroll when in fullscreen focus mode
  useEffect(() => {
    if (!isFullscreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isFullscreen]);

  const showTimedCoaching = useCallback((text: string) => {
    setCoachingBanner(text);
    if (coachingHideTimerRef.current !== null) {
      window.clearTimeout(coachingHideTimerRef.current);
    }
    coachingHideTimerRef.current = window.setTimeout(() => {
      setCoachingBanner(null);
      coachingHideTimerRef.current = null;
    }, 2200);
  }, []);

  const resetCounters = useCallback(() => {
    analyzerRef.current?.reset();
    smootherRef.current.reset();
    feedbackAudio.resetTracking();
    cleanRepsRef.current = 0;
    faultyRepsRef.current = 0;
    holdSecondsRef.current = 0;
    lastMilestoneSecRef.current = 0;
    issuesSummaryRef.current = {};
    lastCountedIssueCodeRef.current = null;
    lastIssueCountMsRef.current = 0;
    wasInFrameRef.current = false;
    inFrameSinceMsRef.current = null;
    outOfFrameSinceMsRef.current = null;
    setCleanReps(0);
    setFaultyReps(0);
    setHoldSeconds(0);
    setFaultCount(0);
    setSaveToast(null);
    setCoachingBanner(null);
  }, []);

  const stopCamera = useCallback((resetUi = true) => {
    sessionTokenRef.current += 1;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (coachingHideTimerRef.current !== null) {
      window.clearTimeout(coachingHideTimerRef.current);
      coachingHideTimerRef.current = null;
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
    setShowGuideModal(false);
    if (resetUi) {
      setIsCameraStarting(false);
      setIsFullscreen(false);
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
      repProgress: 0,
    });
  }, [exercise, resetCounters]);

  // Cleanup camera on unmount
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startPoseLoop = useCallback(
    (token: number, landmarker: PoseLandmarker) => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastFrameTimeRef.current = performance.now();

      if (announcedStartTokenRef.current !== token) {
        announcedStartTokenRef.current = token;
        const ex = exerciseRef.current;
        feedbackAudio.announceStart(ex.englishName, ex.cameraAngle);
      }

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
                } else {
                  faultyRepsRef.current += result.repIncrement;
                  setFaultyReps(faultyRepsRef.current);
                }
                const totalReps = cleanRepsRef.current + faultyRepsRef.current;
                feedbackAudio.announceRep(totalReps, result.cleanRep);
              }

              if (result.holdActive) {
                holdSecondsRef.current += dtSec;
                setHoldSeconds(holdSecondsRef.current);
                const milestone = Math.floor(holdSecondsRef.current / 10) * 10;
                if (milestone >= 10 && milestone > lastMilestoneSecRef.current) {
                  lastMilestoneSecRef.current = milestone;
                  feedbackAudio.announceHoldMilestone(milestone);
                }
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

              // Eyes-free frame presence voice guidance (for back camera / earbuds)
              if (result.visibilityOk) {
                outOfFrameSinceMsRef.current = null;
                if (!wasInFrameRef.current) {
                  if (inFrameSinceMsRef.current === null) {
                    inFrameSinceMsRef.current = now;
                  } else if (now - inFrameSinceMsRef.current >= 600) {
                    wasInFrameRef.current = true;
                    feedbackAudio.announceInFrame();
                  }
                }
              } else {
                inFrameSinceMsRef.current = null;
                if (outOfFrameSinceMsRef.current === null) {
                  outOfFrameSinceMsRef.current = now;
                } else if (now - outOfFrameSinceMsRef.current >= 2500) {
                  wasInFrameRef.current = false;
                  feedbackAudio.announceOutOfFrame(now);
                }
              }

              if (result.coachingHint) {
                showTimedCoaching(result.coachingHint);
              }
              if (result.issues.length === 0 && result.coachingSpeech) {
                feedbackAudio.processCoaching(result.coachingSpeech, now);
              }

              setFrameResult(result);
            } else {
              if (ctx) ctx.clearRect(0, 0, cvs.width, cvs.height);
              feedbackAudio.processIssues([], now);
              inFrameSinceMsRef.current = null;
              if (outOfFrameSinceMsRef.current === null) {
                outOfFrameSinceMsRef.current = now;
              } else if (now - outOfFrameSinceMsRef.current >= 2500) {
                wasInFrameRef.current = false;
                feedbackAudio.announceOutOfFrame(now);
              }
              setFrameResult((prev) => ({
                ...prev,
                status: 'setup',
                visibilityOk: false,
                issues: [],
                setupHint:
                  'Không thấy người trong khung hình. Đặt máy cách 1–1.5m để thấy Vai – Hông – Gối.',
              }));
            }
          } catch (err) {
            console.warn('Pose detection frame error:', err);
          }
        }

        rafRef.current = requestAnimationFrame(loop);
      };

      rafRef.current = requestAnimationFrame(loop);
    },
    [showTimedCoaching]
  );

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
      feedbackAudio.unlockAudio(true);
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
        const isPortraitScreen = window.innerHeight > window.innerWidth;
        const idealW = isPortraitScreen ? 720 : 1280;
        const idealH = isPortraitScreen ? 1280 : 720;

        let stream: MediaStream;
        const preferredConstraints: MediaStreamConstraints = {
          video: deviceId
            ? { deviceId: { exact: deviceId }, width: { ideal: idealW }, height: { ideal: idealH } }
            : { facingMode: { ideal: mode }, width: { ideal: idealW }, height: { ideal: idealH } },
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
        // Keep HTMLAudioElement unlocked & playback audioSession active after getUserMedia
        feedbackAudio.unlockAudio(false);

        // Automatically select the widest available field of view (helps in small rooms)
        try {
          const track = stream.getVideoTracks()[0];
          const caps = track?.getCapabilities?.() as { zoom?: { min?: number } } | undefined;
          if (typeof caps?.zoom?.min === 'number') {
            track
              .applyConstraints({
                advanced: [{ zoom: caps.zoom.min } as unknown as MediaTrackConstraintSet],
              })
              .catch(() => {
                // Ignore unsupported zoom constraint
              });
          }
        } catch {
          // Ignore browsers without getCapabilities()
        }

        facingModeRef.current = mode;
        setFacingMode(mode);
        setIsCameraOn(true);
        setIsCameraStarting(false);
        // Auto-enter fullscreen focus mode on mobile screens so the feed is big from afar
        if (window.innerWidth < 768) {
          setIsFullscreen(true);
        }
        setFrameResult((prev) => ({
          ...prev,
          status: 'setup',
          phase: 'Đang mở AI',
          setupHint: 'Camera đã bật. Đang khởi động AI Pose...',
        }));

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

        if (landmarkerRef.current) {
          setAiState('ready');
          startPoseLoop(token, landmarkerRef.current);
        } else {
          void initAiInBackground(token);
        }
      } catch (err) {
        if (token !== sessionTokenRef.current) return;
        setIsCameraStarting(false);
        setIsFullscreen(false);
        const raw = formatRawError(err);
        setErrorDetail(raw);

        if (err instanceof DOMException && err.name === 'NotAllowedError') {
          setErrorMsg(
            'Chưa được cấp quyền camera. Bấm biểu tượng khóa/cài đặt bên trái thanh địa chỉ để cho phép Camera (và kiểm tra quyền Camera của trình duyệt trong Cài đặt hệ thống).'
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

  const isRepExercise = exercise.targetUnit === 'reps';
  const repProgressPct = Math.round((frameResult.repProgress ?? 0) * 100);
  const reachedTargetDepth = repProgressPct >= 98;
  const mediaFitClass = fitMode === 'contain' ? 'object-contain' : 'object-cover';

  return (
    <div className="space-y-4">
      {/* Control Toolbar (hidden behind fullscreen overlay when active) */}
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

        {isCameraOn && (
          <button
            onClick={() => setIsFullscreen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/50 bg-sky-500/15 px-3.5 py-2.5 text-sm font-semibold text-sky-200 transition hover:bg-sky-500/25"
          >
            <Maximize2 className="h-4 w-4" />
            Toàn màn hình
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
          onClick={() => {
            if (audioMode === 'muted') {
              onAudioModeChange('voice-beep');
            }
            const diag = feedbackAudio.testSound();
            setSaveToast(diag);
            window.setTimeout(() => setSaveToast(null), 4000);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-2.5 text-sm font-medium text-sky-200 transition hover:bg-sky-500/25"
        >
          <Volume2 className="h-4 w-4" />
          Thử loa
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

      {saveToast && !isFullscreen && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-sm text-emerald-200">
          {saveToast}
        </div>
      )}

      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-500/50 bg-red-950/50 p-3.5 text-sm text-red-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
          <div className="space-y-1">
            <p>{errorMsg}</p>
            {errorDetail && <p className="font-mono text-xs text-red-300/80">{errorDetail}</p>}
          </div>
        </div>
      )}

      {isCameraOn && aiState === 'error' && !isFullscreen && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/50 bg-amber-950/40 px-4 py-2.5 text-sm text-amber-100">
          <div className="min-w-0">
            <p className="font-semibold">Camera đã lên nhưng AI Pose chưa khởi động được.</p>
            {aiError && (
              <p className="mt-0.5 break-all font-mono text-xs text-amber-200/80">{aiError}</p>
            )}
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

      {/* Video + Skeleton Stage (morphs cleanly into full-screen focus mode) */}
      <div
        className={
          isFullscreen
            ? `fixed inset-0 z-50 h-[100dvh] w-screen overflow-hidden bg-black ${PERIMETER_RING[frameResult.status]}`
            : `relative aspect-[3/4] w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-black sm:aspect-video ${
                isCameraOn ? PERIMETER_RING[frameResult.status] : ''
              }`
        }
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`h-full w-full ${mediaFitClass} ${facingMode === 'user' ? '-scale-x-100' : ''}`}
        />
        <canvas
          ref={canvasRef}
          className={`pointer-events-none absolute inset-0 h-full w-full ${mediaFitClass}`}
        />

        {/* Pre-start setup guide with inline SVG posture diagram */}
        {!isCameraOn && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 overflow-y-auto bg-slate-950/92 p-4 text-center sm:p-6">
            {isCameraStarting ? (
              <>
                <Loader2 className="h-10 w-10 animate-spin text-emerald-400" />
                <p className="text-base font-semibold text-slate-100">
                  Đang xin quyền và mở camera...
                </p>
                <p className="text-sm text-slate-400">
                  Bấm <strong>Cho phép (Allow)</strong> nếu trình duyệt hỏi quyền Camera.
                </p>
              </>
            ) : (
              <>
                <PostureGuideSvg exerciseId={exercise.id} compact />
                <div className="max-w-md space-y-1">
                  <p className="text-sm font-bold text-slate-100 sm:text-base">
                    {exercise.id === 'side-plank'
                      ? 'Đặt máy chính diện cách 1–1.5m (chỉ cần thấy Vai – Hông – Gối)'
                      : 'Đặt máy cách 1–1.5m góc 90° (chỉ cần thấy Vai – Hông – Gối)'}
                  </p>
                  <p className="text-xs text-slate-400 sm:text-sm">
                    Có thể đeo tai nghe tập không cần nhìn màn hình, hoặc mở trên MacBook đặt ghế để xem to hơn.
                  </p>
                </div>
                <p className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-[11px] text-slate-400">
                  Tự mở Toàn màn hình trên điện thoại • AI chạy 100% trên máy
                </p>
                <p className="max-w-md text-[11px] text-amber-300/90">
                  iPhone: nhớ tắt cần gạt im lặng bên hông máy để nghe tiếng bíp & giọng đọc.
                </p>
              </>
            )}
          </div>
        )}

        {/* Active HUD Overlay */}
        {isCameraOn && (
          <>
            {/* Top HUD Row: Giant Rep/Hold counter + Status badge + Floating Controls */}
            <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-slate-950/85 via-slate-950/45 to-transparent p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-4">
              <div className="flex items-start justify-between gap-2">
                {/* Left: Status + Giant Counter */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-extrabold tracking-wide shadow sm:text-sm ${badge.cls}`}
                    >
                      {frameResult.status === 'good' && <CheckCircle2 className="h-4 w-4" />}
                      {(frameResult.status === 'danger' || frameResult.status === 'warning') && (
                        <AlertTriangle className="h-4 w-4" />
                      )}
                      {badge.text}
                    </div>
                    {aiState === 'loading' && (
                      <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/50 bg-slate-950/85 px-2.5 py-1 text-[11px] font-medium text-sky-200">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Tải AI...
                      </div>
                    )}
                  </div>

                  {/* Giant Counter readable from 2-3m away (extra large on MacBook fullscreen) */}
                  <div className="inline-flex items-baseline gap-2.5 rounded-2xl border border-white/15 bg-slate-950/75 px-3.5 py-1.5 backdrop-blur-sm">
                    {isRepExercise ? (
                      <>
                        <span className="tabular-nums text-5xl font-black leading-none text-emerald-400 sm:text-7xl md:text-8xl">
                          {cleanReps}
                        </span>
                        <div className="text-left leading-tight">
                          <div className="text-[11px] font-bold uppercase text-slate-300">
                            Chuẩn
                          </div>
                          {faultyReps > 0 && (
                            <div className="tabular-nums text-sm font-extrabold text-red-400">
                              +{faultyReps} lỗi
                            </div>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        <span className="tabular-nums text-5xl font-black leading-none text-emerald-400 sm:text-7xl md:text-8xl">
                          {holdSeconds.toFixed(0)}s
                        </span>
                        <span className="text-sm font-semibold text-slate-300">
                          / {exercise.defaultTarget}s
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Right: Compact Floating Controls */}
                <div className="pointer-events-auto flex flex-col items-end gap-2">
                  <div className="flex flex-wrap justify-end gap-1.5">
                    <button
                      onClick={() => setShowGuideModal(true)}
                      aria-label="Xem hướng dẫn tư thế"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/20 bg-slate-950/75 text-sky-300 backdrop-blur-sm hover:bg-slate-900"
                    >
                      <HelpCircle className="h-5 w-5" />
                    </button>
                    <button
                      onClick={cycleAudioMode}
                      aria-label="Đổi chế độ âm thanh"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/20 bg-slate-950/75 text-emerald-300 backdrop-blur-sm hover:bg-slate-900"
                    >
                      <AudioIcon className="h-5 w-5" />
                    </button>
                    <button
                      onClick={handleFlipCamera}
                      aria-label="Đổi camera trước/sau"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/20 bg-slate-950/75 text-slate-100 backdrop-blur-sm hover:bg-slate-900"
                    >
                      <FlipHorizontal className="h-5 w-5" />
                    </button>
                    <button
                      onClick={() => setIsFullscreen((f) => !f)}
                      aria-label={isFullscreen ? 'Thu gọn' : 'Toàn màn hình'}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/20 bg-slate-950/75 text-slate-100 backdrop-blur-sm hover:bg-slate-900"
                    >
                      {isFullscreen ? (
                        <Minimize2 className="h-5 w-5" />
                      ) : (
                        <Maximize2 className="h-5 w-5" />
                      )}
                    </button>
                  </div>

                  {/* Primary Metric Pill + Fit toggle */}
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setFitMode((m) => (m === 'contain' ? 'cover' : 'contain'))}
                      className="rounded-lg border border-white/20 bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold text-slate-200 backdrop-blur-sm hover:bg-slate-900"
                    >
                      {fitMode === 'contain' ? 'Vừa khung' : 'Lấp đầy'}
                    </button>
                    <div className="rounded-lg border border-white/15 bg-slate-950/75 px-2.5 py-1 text-right backdrop-blur-sm">
                      <span className="mr-1.5 text-[10px] uppercase text-slate-400">
                        {frameResult.primaryMetric.label}
                      </span>
                      <span className="tabular-nums text-sm font-extrabold text-white">
                        {frameResult.primaryMetric.value}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right-edge Vertical Live Depth Gauge for Rep-based Exercises */}
            {isRepExercise && aiState === 'ready' && frameResult.visibilityOk && (
              <div className="pointer-events-none absolute right-3 top-1/2 flex -translate-y-1/2 flex-col items-center gap-1.5 sm:right-4">
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${
                    reachedTargetDepth
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-950/80 text-slate-200'
                  }`}
                >
                  {reachedTargetDepth ? 'ĐỦ SÂU' : `${repProgressPct}%`}
                </span>
                <div className="relative h-44 w-4 overflow-hidden rounded-full border-2 border-white/30 bg-slate-950/70 backdrop-blur-sm sm:h-52">
                  {/* Target depth line at top */}
                  <div className="absolute inset-x-0 top-1 z-10 h-0.5 bg-white/80" />
                  <div
                    className={`absolute inset-x-0 bottom-0 transition-all duration-75 ${
                      frameResult.status === 'danger'
                        ? 'bg-red-500'
                        : reachedTargetDepth
                          ? 'bg-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.9)]'
                          : 'bg-sky-400'
                    }`}
                    style={{ height: `${repProgressPct}%` }}
                  />
                </div>
                <span className="rounded bg-slate-950/75 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-slate-300">
                  Độ sâu
                </span>
              </div>
            )}

            {/* Bottom Alert / Coaching / Setup Banner + Fullscreen Action Bar */}
            <div className="absolute inset-x-0 bottom-0 space-y-2 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-transparent p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4">
              {primaryIssue ? (
                <div
                  className={`pointer-events-none rounded-xl border px-4 py-3 text-center text-base font-extrabold shadow-xl sm:text-xl md:text-2xl ${
                    primaryIssue.severity === 'danger'
                      ? 'border-red-300 bg-red-600/95 text-white'
                      : 'border-amber-200 bg-amber-500/95 text-slate-950'
                  }`}
                >
                  {primaryIssue.label} — {primaryIssue.speech}!
                </div>
              ) : coachingBanner ? (
                <div className="pointer-events-none rounded-xl border border-amber-300/80 bg-amber-500/90 px-4 py-2.5 text-center text-sm font-extrabold text-slate-950 shadow-lg sm:text-lg md:text-2xl">
                  {coachingBanner}
                </div>
              ) : frameResult.setupHint ? (
                <div className="pointer-events-none rounded-xl border border-sky-400/60 bg-slate-900/90 px-4 py-2 text-center text-xs font-semibold text-sky-100 sm:text-sm">
                  {frameResult.setupHint}
                </div>
              ) : null}

              {isFullscreen && (
                <div className="flex items-center justify-center gap-2">
                  {saveToast && (
                    <span className="rounded-lg bg-emerald-500/90 px-3 py-1.5 text-xs font-bold text-slate-950">
                      {saveToast}
                    </span>
                  )}
                  <button
                    onClick={resetCounters}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-slate-950/80 px-3.5 py-2 text-xs font-semibold text-slate-100 backdrop-blur-sm"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Đếm lại
                  </button>
                  <button
                    onClick={handleSave}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/60 bg-emerald-500/25 px-4 py-2 text-xs font-bold text-emerald-200 backdrop-blur-sm"
                  >
                    <Save className="h-4 w-4" />
                    Lưu hiệp
                  </button>
                  <button
                    onClick={() => stopCamera(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-red-600/90 px-4 py-2 text-xs font-bold text-white"
                  >
                    <CameraOff className="h-4 w-4" />
                    Tắt cam
                  </button>
                </div>
              )}

              {aiState === 'error' && isFullscreen && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/60 bg-amber-950/90 px-3 py-2 text-xs text-amber-100">
                  <span className="truncate">AI chưa khởi động: {aiError}</span>
                  <button
                    onClick={() => void initAiInBackground(sessionTokenRef.current)}
                    className="shrink-0 rounded-lg bg-amber-400 px-2.5 py-1 font-bold text-slate-950"
                  >
                    Thử lại
                  </button>
                </div>
              )}
            </div>

            {/* Quick Posture Guide Modal inside camera stage */}
            {showGuideModal && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm">
                <div className="w-full max-w-md space-y-3 rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-white">
                      Tư thế chuẩn: {exercise.englishName}
                    </h3>
                    <button
                      onClick={() => setShowGuideModal(false)}
                      aria-label="Đóng hướng dẫn"
                      className="rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                  <PostureGuideSvg exerciseId={exercise.id} />
                  <ul className="space-y-1 text-xs text-slate-200 sm:text-sm">
                    {exercise.cues.map((c) => (
                      <li key={c} className="flex gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="rounded-xl border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                    <strong>Tránh:</strong> {exercise.avoid.join(' • ')}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Summary metrics bar below the stage (visible outside fullscreen) */}
      <div className="grid grid-cols-3 gap-3">
        {!isRepExercise ? (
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
