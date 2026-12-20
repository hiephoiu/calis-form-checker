import {
  calculateAngle,
  calculateVerticalLean,
  hasRequiredVisibility,
  pickDominantSide,
  type PoseLandmark,
} from '../../vision/geometry';
import type { AnalyzerFrameResult, ExerciseAnalyzer, FormIssue } from '../types';

export function createSplitSquatAnalyzer(): ExerciseAnalyzer {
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
        setupHint: 'Chưa thấy đủ thân và chân. Đứng nghiêng 90° cách camera 2–2.5m.',
      };
    }

    const s = landmarks[shoulder];
    const h = landmarks[hip];
    const k = landmarks[knee];
    const a = landmarks[ankle];

    const torsoLean = calculateVerticalLean(s, h);
    const kneeAngle = calculateAngle(h, k, a);
    const issues: FormIssue[] = [];

    if (torsoLean > 18) {
      issues.push({
        code: 'torso_lean',
        label: 'Đổ thân về trước',
        speech: 'Giữ lưng thẳng đứng',
        severity: 'danger',
        joints: [[shoulder, hip]],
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
      primaryMetric: { label: 'Độ nghiêng thân', value: `${Math.round(torsoLean)}°` },
      angles: [
        {
          jointIndex: shoulder,
          label: 'Thân',
          degrees: torsoLean,
          severity: hasDanger ? 'danger' : 'normal',
        },
        {
          jointIndex: knee,
          label: 'Gối',
          degrees: kneeAngle,
          severity: 'normal',
        },
      ],
      issues,
      repIncrement,
      cleanRep,
      holdActive: false,
      phase: state === 'down' ? 'Đang hạ thấp' : 'Đứng thẳng',
      visibilityOk: true,
    };
  };

  return { analyze, reset };
}
