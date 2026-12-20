import {
  calculateAngle,
  calculateHorizontalTilt,
  calculateSignedBodyDeviation,
  getVisibility,
  hasRequiredVisibility,
  pickDominantSide,
  type PoseLandmark,
} from '../../vision/geometry';
import type { AnalyzerFrameResult, ExerciseAnalyzer, FormIssue } from '../types';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function createPushupAnalyzer(): ExerciseAnalyzer {
  let state: 'up' | 'down' = 'up';
  let faultInCurrentRep = false;
  let topGapBaseline = 0;
  let maxProgressInAttempt = 0;

  const reset = () => {
    state = 'up';
    faultInCurrentRep = false;
    topGapBaseline = 0;
    maxProgressInAttempt = 0;
  };

  const analyze = (landmarks: PoseLandmark[], _dtSec: number): AnalyzerFrameResult => {
    const dom = pickDominantSide(landmarks);
    const { shoulder, elbow, wrist, hip, knee, ankle } = dom.indices;
    const useAnkle = getVisibility(landmarks[ankle]) >= 0.5;
    const useKnee = getVisibility(landmarks[knee]) >= 0.5;

    if (
      !hasRequiredVisibility(landmarks, [shoulder, elbow, wrist, hip], 0.5) ||
      (!useAnkle && !useKnee)
    ) {
      return {
        status: 'setup',
        primaryMetric: { label: 'Góc khuỷu', value: '--' },
        angles: [],
        issues: [],
        repIncrement: 0,
        cleanRep: false,
        holdActive: false,
        phase: 'setup',
        visibilityOk: false,
        setupHint: 'Chưa thấy đủ vai – hông – gối. Đặt máy cách 1–1.5m góc ngang hoặc chéo 45°.',
      };
    }

    const distalIdx = useAnkle ? ankle : knee;
    const s = landmarks[shoulder];
    const e = landmarks[elbow];
    const w = landmarks[wrist];
    const h = landmarks[hip];
    const d = landmarks[distalIdx];

    // Relaxed to 60° so phones placed on a chair/bed or at 45° diagonal angles work cleanly
    const bodyTilt = calculateHorizontalTilt(s, d);
    if (bodyTilt > 60) {
      return {
        status: 'setup',
        primaryMetric: { label: 'Tư thế', value: 'Vào vị trí' },
        angles: [],
        issues: [],
        repIncrement: 0,
        cleanRep: false,
        holdActive: false,
        phase: 'setup',
        visibilityOk: true,
        setupHint: 'Hãy vào tư thế chống tay hít đất (góc ngang 90° hoặc chéo 45°) để bắt đầu đếm.',
      };
    }

    const elbowAngle = calculateAngle(s, e, w);
    const bodyDeviation = calculateSignedBodyDeviation(s, h, d);

    // Hybrid rep detection: combines elbow bend AND shoulder-to-wrist vertical drop
    // so push-ups are caught reliably even at 45° front-diagonal angles where the forearm foreshortens.
    const currentGap = Math.max(0, w.y - s.y);
    if (state === 'up' && elbowAngle >= 145 && currentGap > 0.06) {
      topGapBaseline =
        topGapBaseline === 0
          ? currentGap
          : topGapBaseline * 0.85 + currentGap * 0.15;
    }

    const dropRatio =
      topGapBaseline > 0.06 ? clamp01(1 - currentGap / topGapBaseline) : 0;
    const elbowProgress = clamp01((150 - elbowAngle) / (150 - 115));
    const dropProgress = clamp01(dropRatio / 0.36);
    const repProgress = Math.max(elbowProgress, dropProgress);

    const issues: FormIssue[] = [];

    if (bodyDeviation < -12) {
      issues.push({
        code: 'lumbar_sag',
        label: 'Võng lưng dưới',
        speech: 'Võng lưng, siết mông',
        severity: 'danger',
        joints: [
          [shoulder, hip],
          [hip, distalIdx],
        ],
      });
    } else if (bodyDeviation > 16) {
      issues.push({
        code: 'hip_pike',
        label: 'Mông quá cao',
        speech: 'Hạ mông thẳng người',
        severity: 'warning',
        joints: [
          [shoulder, hip],
          [hip, distalIdx],
        ],
      });
    }

    const hasDanger = issues.some((i) => i.severity === 'danger');
    const hasWarning = issues.some((i) => i.severity === 'warning');
    if (hasDanger && state === 'down') {
      faultInCurrentRep = true;
    }

    let repIncrement = 0;
    let cleanRep = false;
    let coachingHint: string | undefined;
    let coachingSpeech: string | undefined;

    const reachedBottom = elbowAngle <= 115 || dropRatio >= 0.36;
    const backAtTop = elbowAngle >= 145 && dropRatio <= 0.2;

    if (state === 'up') {
      if (repProgress > maxProgressInAttempt) {
        maxProgressInAttempt = repProgress;
      }
      if (reachedBottom) {
        state = 'down';
        faultInCurrentRep = hasDanger;
        maxProgressInAttempt = 0;
      } else if (
        elbowAngle >= 145 &&
        dropRatio <= 0.15 &&
        maxProgressInAttempt >= 0.45 &&
        maxProgressInAttempt < 0.98
      ) {
        coachingHint = 'Chưa đủ sâu — hạ ngực thấp thêm chút';
        coachingSpeech = 'Xuống sâu thêm chút';
        maxProgressInAttempt = 0;
        faultInCurrentRep = false;
      } else if (hasDanger && !backAtTop) {
        faultInCurrentRep = true;
      } else if (backAtTop) {
        maxProgressInAttempt = 0;
      }
    } else if (state === 'down' && backAtTop) {
      repIncrement = 1;
      cleanRep = !faultInCurrentRep && !hasDanger;
      state = 'up';
      faultInCurrentRep = false;
      maxProgressInAttempt = 0;
    }

    const status = hasDanger ? 'danger' : hasWarning ? 'warning' : 'good';

    return {
      status,
      primaryMetric: { label: 'Góc khuỷu', value: `${Math.round(elbowAngle)}°` },
      angles: [
        {
          jointIndex: elbow,
          label: 'Khuỷu',
          degrees: elbowAngle,
          severity: 'normal',
        },
        {
          jointIndex: hip,
          label: 'Lưng',
          degrees: Math.abs(bodyDeviation),
          severity: hasDanger ? 'danger' : hasWarning ? 'warning' : 'normal',
        },
      ],
      issues,
      repIncrement,
      cleanRep,
      holdActive: false,
      phase: state === 'down' ? 'Đang xuống / Đẩy lên' : 'Sẵn sàng',
      visibilityOk: true,
      repProgress,
      coachingHint,
      coachingSpeech,
    };
  };

  return { analyze, reset };
}
