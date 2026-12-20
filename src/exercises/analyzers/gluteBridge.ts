import {
  calculateHorizontalTilt,
  calculateSignedBodyDeviation,
  hasRequiredVisibility,
  pickDominantSide,
  type PoseLandmark,
} from '../../vision/geometry';
import type { AnalyzerFrameResult, ExerciseAnalyzer, FormIssue } from '../types';

export function createGluteBridgeAnalyzer(): ExerciseAnalyzer {
  let state: 'down' | 'up' = 'down';
  let faultInCurrentRep = false;

  const reset = () => {
    state = 'down';
    faultInCurrentRep = false;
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

    // Supine guard: shoulder should not be far above knee vertically (person standing upright)
    const skTilt = calculateHorizontalTilt(s, k);
    if (skTilt > 45) {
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
    //   - near 0° ([-12°, +8°]): straight shoulder-hip-knee bridge peak
    //   - > +8°: lumbar hyperextension (pushing belly/ribs too high)
    const deviation = calculateSignedBodyDeviation(s, h, k);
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

    if (state === 'down' && deviation >= -12) {
      state = 'up';
      faultInCurrentRep = hasDanger;
    } else if (state === 'up' && deviation < -28) {
      repIncrement = 1;
      cleanRep = !faultInCurrentRep && !hasDanger;
      state = 'down';
      faultInCurrentRep = false;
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
    };
  };

  return { analyze, reset };
}
