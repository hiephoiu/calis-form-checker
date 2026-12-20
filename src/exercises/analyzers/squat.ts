import {
  calculateAngle,
  calculateVerticalLean,
  hasRequiredVisibility,
  pickDominantSide,
  type PoseLandmark,
} from '../../vision/geometry';
import type { AnalyzerFrameResult, ExerciseAnalyzer, FormIssue } from '../types';

export function createSquatAnalyzer(): ExerciseAnalyzer {
  let state: 'standing' | 'down' = 'standing';
  let faultInCurrentRep = false;

  const reset = () => {
    state = 'standing';
    faultInCurrentRep = false;
  };

  const analyze = (landmarks: PoseLandmark[], _dtSec: number): AnalyzerFrameResult => {
    const dom = pickDominantSide(landmarks);
    const { shoulder, hip, knee, ankle } = dom.indices;

    if (!hasRequiredVisibility(landmarks, [shoulder, hip, knee, ankle], 0.5)) {
      return {
        status: 'setup',
        primaryMetric: { label: 'Góc gối', value: '--' },
        angles: [],
        issues: [],
        repIncrement: 0,
        cleanRep: false,
        holdActive: false,
        phase: 'setup',
        visibilityOk: false,
        setupHint: 'Chưa thấy đủ vai – hông – gối – cổ chân. Đứng nghiêng 90°, cách camera 2–2.5m.',
      };
    }

    const s = landmarks[shoulder];
    const h = landmarks[hip];
    const k = landmarks[knee];
    const a = landmarks[ankle];

    const torsoLean = calculateVerticalLean(s, h);
    const kneeAngle = calculateAngle(h, k, a);
    const issues: FormIssue[] = [];

    if (torsoLean > 35) {
      issues.push({
        code: 'excessive_lean',
        label: 'Đổ lưng về trước quá gắt',
        speech: 'Mở ngực, giữ lưng thẳng hơn',
        severity: 'danger',
        joints: [[shoulder, hip]],
      });
    }

    if (kneeAngle < 65) {
      issues.push({
        code: 'too_deep_buttwink',
        label: 'Xuống quá sâu (dễ cụp lưng L4-L5)',
        speech: 'Chỉ xuống ngang song song',
        severity: 'danger',
        joints: [
          [shoulder, hip],
          [hip, knee],
        ],
      });
    }

    const hasDanger = issues.some((i) => i.severity === 'danger');
    if (hasDanger && state === 'down') {
      faultInCurrentRep = true;
    }

    let repIncrement = 0;
    let cleanRep = false;

    if (state === 'standing' && kneeAngle < 105) {
      state = 'down';
      faultInCurrentRep = hasDanger;
    } else if (state === 'down' && kneeAngle > 150) {
      repIncrement = 1;
      cleanRep = !faultInCurrentRep && !hasDanger;
      state = 'standing';
      faultInCurrentRep = false;
    } else if (state === 'standing' && kneeAngle < 155 && hasDanger) {
      faultInCurrentRep = true;
    }

    const status = hasDanger ? 'danger' : 'good';

    return {
      status,
      primaryMetric: { label: 'Góc gối', value: `${Math.round(kneeAngle)}°` },
      angles: [
        {
          jointIndex: knee,
          label: 'Gối',
          degrees: kneeAngle,
          severity: kneeAngle < 65 ? 'danger' : 'normal',
        },
        {
          jointIndex: shoulder,
          label: 'Thân',
          degrees: torsoLean,
          severity: torsoLean > 35 ? 'danger' : 'normal',
        },
      ],
      issues,
      repIncrement,
      cleanRep,
      holdActive: false,
      phase: state === 'down' ? 'Đang hạ / Đứng lên' : 'Đứng thẳng',
      visibilityOk: true,
    };
  };

  return { analyze, reset };
}
