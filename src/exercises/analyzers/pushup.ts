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
  let minElbowInAttempt = 180;

  const reset = () => {
    state = 'up';
    faultInCurrentRep = false;
    minElbowInAttempt = 180;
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
        setupHint: 'Chưa thấy đủ vai – hông – gối. Đặt máy cách 1–1.5m góc ngang 90°.',
      };
    }

    const distalIdx = useAnkle ? ankle : knee;

    const s = landmarks[shoulder];
    const e = landmarks[elbow];
    const w = landmarks[wrist];
    const h = landmarks[hip];
    const d = landmarks[distalIdx];

    const bodyTilt = calculateHorizontalTilt(s, d);
    if (bodyTilt > 45) {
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
        setupHint: 'Hãy vào tư thế chống tay hít đất ngang màn hình để bắt đầu đếm.',
      };
    }

    const elbowAngle = calculateAngle(s, e, w);
    const bodyDeviation = calculateSignedBodyDeviation(s, h, d);
    const repProgress = clamp01((155 - elbowAngle) / (155 - 105));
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

    if (state === 'up') {
      if (elbowAngle < minElbowInAttempt) {
        minElbowInAttempt = elbowAngle;
      }
      if (elbowAngle <= 105) {
        state = 'down';
        faultInCurrentRep = hasDanger;
        minElbowInAttempt = 180;
      } else if (elbowAngle >= 148 && minElbowInAttempt >= 106 && minElbowInAttempt <= 132) {
        coachingHint = 'Chưa đủ sâu — hạ ngực thấp thêm chút';
        coachingSpeech = 'Xuống sâu thêm chút';
        minElbowInAttempt = 180;
        faultInCurrentRep = false;
      } else if (hasDanger && elbowAngle < 148) {
        faultInCurrentRep = true;
      } else if (elbowAngle >= 148) {
        minElbowInAttempt = 180;
      }
    } else if (state === 'down' && elbowAngle >= 148) {
      repIncrement = 1;
      cleanRep = !faultInCurrentRep && !hasDanger;
      state = 'up';
      faultInCurrentRep = false;
      minElbowInAttempt = 180;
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
