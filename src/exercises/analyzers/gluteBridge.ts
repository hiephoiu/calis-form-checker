import {
  calculateHorizontalTilt,
  calculateSignedBodyDeviation,
  hasRequiredVisibility,
  pickDominantSide,
  type PoseLandmark,
} from '../../vision/geometry';
import type { AnalyzerFrameResult, ExerciseAnalyzer, FormIssue } from '../types';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function createGluteBridgeAnalyzer(): ExerciseAnalyzer {
  let state: 'down' | 'up' = 'down';
  let faultInCurrentRep = false;
  let maxDeviationInAttempt = -90;

  const reset = () => {
    state = 'down';
    faultInCurrentRep = false;
    maxDeviationInAttempt = -90;
  };

  const analyze = (landmarks: PoseLandmark[], _dtSec: number): AnalyzerFrameResult => {
    const dom = pickDominantSide(landmarks);
    const { shoulder, hip, knee } = dom.indices;

    if (!hasRequiredVisibility(landmarks, [shoulder, hip, knee], 0.5)) {
      return {
        status: 'setup',
        primaryMetric: { label: 'Đỉnh hông', value: '--' },
        angles: [],
        issues: [],
        repIncrement: 0,
        cleanRep: false,
        holdActive: false,
        phase: 'setup',
        visibilityOk: false,
        setupHint: 'Chưa thấy rõ vai – hông – gối. Đặt camera ngang thảm góc 90°.',
      };
    }

    const s = landmarks[shoulder];
    const h = landmarks[hip];
    const k = landmarks[knee];

    const skTilt = calculateHorizontalTilt(s, k);
    if (skTilt > 60) {
      return {
        status: 'setup',
        primaryMetric: { label: 'Tư thế', value: 'Nằm ngửa' },
        angles: [],
        issues: [],
        repIncrement: 0,
        cleanRep: false,
        holdActive: false,
        phase: 'setup',
        visibilityOk: true,
        setupHint: 'Nằm ngửa co gối trên thảm để bắt đầu đo cầu mông.',
      };
    }

    // Signed deviation of hip from straight shoulder -> knee line:
    //   - negative (e.g. -35°): hips resting down on floor
    //   - near 0° ([-14°, +8°]): straight shoulder-hip-knee bridge peak
    //   - > +8°: lumbar hyperextension (pushing belly/ribs too high)
    const deviation = calculateSignedBodyDeviation(s, h, k);
    const repProgress = clamp01((deviation - -32) / (-14 - -32));
    const issues: FormIssue[] = [];

    if (deviation > 8) {
      issues.push({
        code: 'lumbar_hyperextension',
        label: 'Ưỡn lưng quá cao',
        speech: 'Hạ nhẹ hông, không ưỡn lưng',
        severity: 'danger',
        joints: [
          [shoulder, hip],
          [hip, knee],
        ],
      });
    }

    const hasDanger = issues.some((i) => i.severity === 'danger');
    if (hasDanger && state === 'up') {
      faultInCurrentRep = true;
    }

    let repIncrement = 0;
    let cleanRep = false;
    let coachingHint: string | undefined;
    let coachingSpeech: string | undefined;

    if (state === 'down') {
      if (deviation > maxDeviationInAttempt) {
        maxDeviationInAttempt = deviation;
      }
      if (deviation >= -14) {
        state = 'up';
        faultInCurrentRep = hasDanger;
        maxDeviationInAttempt = -90;
      } else if (deviation <= -20 && maxDeviationInAttempt >= -19 && maxDeviationInAttempt <= -15) {
        coachingHint = 'Nâng hông cao thêm chút cho thẳng vai gối';
        coachingSpeech = 'Nâng hông cao thêm chút';
        maxDeviationInAttempt = -90;
        faultInCurrentRep = false;
      } else if (deviation <= -20) {
        maxDeviationInAttempt = -90;
      }
    } else if (state === 'up' && deviation <= -20) {
      repIncrement = 1;
      cleanRep = !faultInCurrentRep && !hasDanger;
      state = 'down';
      faultInCurrentRep = false;
      maxDeviationInAttempt = -90;
    }

    const status = hasDanger ? 'danger' : 'good';

    return {
      status,
      primaryMetric: {
        label: 'Lệch hông',
        value: `${deviation >= 0 ? '+' : ''}${Math.round(deviation)}°`,
      },
      angles: [
        {
          jointIndex: hip,
          label: 'Hông',
          degrees: deviation,
          severity: hasDanger ? 'danger' : 'normal',
        },
      ],
      issues,
      repIncrement,
      cleanRep,
      holdActive: false,
      phase: state === 'up' ? 'Giữ đỉnh cầu mông' : 'Hạ nghỉ',
      visibilityOk: true,
      repProgress,
      coachingHint,
      coachingSpeech,
    };
  };

  return { analyze, reset };
}
