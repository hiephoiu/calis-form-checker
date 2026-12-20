import {
  calculateAngle,
  calculateHorizontalTilt,
  calculateSignedBodyDeviation,
  hasRequiredVisibility,
  pickDominantSide,
  type PoseLandmark,
} from '../../vision/geometry';
import type { AnalyzerFrameResult, ExerciseAnalyzer, FormIssue } from '../types';

export function createPushupAnalyzer(): ExerciseAnalyzer {
  let state: 'up' | 'down' = 'up';
  let faultInCurrentRep = false;

  const reset = () => {
    state = 'up';
    faultInCurrentRep = false;
  };

  const analyze = (landmarks: PoseLandmark[], _dtSec: number): AnalyzerFrameResult => {
    const dom = pickDominantSide(landmarks);
    const { shoulder, elbow, wrist, hip, ankle } = dom.indices;

    if (!hasRequiredVisibility(landmarks, [shoulder, elbow, wrist, hip, ankle], 0.5)) {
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
        setupHint: 'Chưa thấy đủ vai – hông – cổ chân. Đặt camera ngang hông góc 90°, cách ~2m.',
      };
    }

    const s = landmarks[shoulder];
    const e = landmarks[elbow];
    const w = landmarks[wrist];
    const h = landmarks[hip];
    const a = landmarks[ankle];

    const bodyTilt = calculateHorizontalTilt(s, a);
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
    const bodyDeviation = calculateSignedBodyDeviation(s, h, a);
    const issues: FormIssue[] = [];

    if (bodyDeviation < -12) {
      issues.push({
        code: 'lumbar_sag',
        label: 'Võng lưng dưới',
        speech: 'Võng lưng, siết mông',
        severity: 'danger',
        joints: [
          [shoulder, hip],
          [hip, ankle],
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
          [hip, ankle],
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

    if (state === 'up' && elbowAngle < 95) {
      state = 'down';
      faultInCurrentRep = hasDanger;
    } else if (state === 'down' && elbowAngle > 150) {
      repIncrement = 1;
      cleanRep = !faultInCurrentRep && !hasDanger;
      state = 'up';
      faultInCurrentRep = false;
    } else if (state === 'up' && hasDanger && elbowAngle < 155) {
      faultInCurrentRep = true;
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
    };
  };

  return { analyze, reset };
}
