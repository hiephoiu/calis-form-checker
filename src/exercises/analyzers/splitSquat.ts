import {
  calculateAngle,
  calculateVerticalLean,
  estimateKneeAngleFromThigh,
  getVisibility,
  hasRequiredVisibility,
  pickDominantSide,
  type PoseLandmark,
} from '../../vision/geometry';
import type { AnalyzerFrameResult, ExerciseAnalyzer, FormIssue } from '../types';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function createSplitSquatAnalyzer(): ExerciseAnalyzer {
  let state: 'standing' | 'down' = 'standing';
  let faultInCurrentRep = false;
  let minKneeInAttempt = 180;

  const reset = () => {
    state = 'standing';
    faultInCurrentRep = false;
    minKneeInAttempt = 180;
  };

  const analyze = (landmarks: PoseLandmark[], _dtSec: number): AnalyzerFrameResult => {
    const dom = pickDominantSide(landmarks);
    const { shoulder, hip, knee, ankle } = dom.indices;

    if (!hasRequiredVisibility(landmarks, [shoulder, hip, knee], 0.5)) {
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
        setupHint: 'Chưa thấy đủ vai – hông – gối. Đứng nghiêng 90°, cách máy 1–1.5m.',
      };
    }

    const s = landmarks[shoulder];
    const h = landmarks[hip];
    const k = landmarks[knee];
    const useAnkle = getVisibility(landmarks[ankle]) >= 0.5;

    const torsoLean = calculateVerticalLean(s, h);
    const kneeAngle = useAnkle
      ? calculateAngle(h, k, landmarks[ankle])
      : estimateKneeAngleFromThigh(h, k);
    const repProgress = clamp01((160 - kneeAngle) / (160 - 112));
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
    let coachingHint: string | undefined;
    let coachingSpeech: string | undefined;

    if (state === 'standing') {
      if (kneeAngle < minKneeInAttempt) {
        minKneeInAttempt = kneeAngle;
      }
      if (kneeAngle <= 112) {
        state = 'down';
        faultInCurrentRep = hasDanger;
        minKneeInAttempt = 180;
      } else if (kneeAngle >= 150 && minKneeInAttempt >= 113 && minKneeInAttempt <= 138) {
        coachingHint = 'Hạ gối sau thấp thêm chút';
        coachingSpeech = 'Hạ gối sâu thêm chút';
        minKneeInAttempt = 180;
        faultInCurrentRep = false;
      } else if (kneeAngle < 150 && hasDanger) {
        faultInCurrentRep = true;
      } else if (kneeAngle >= 150) {
        minKneeInAttempt = 180;
      }
    } else if (state === 'down' && kneeAngle >= 150) {
      repIncrement = 1;
      cleanRep = !faultInCurrentRep && !hasDanger;
      state = 'standing';
      faultInCurrentRep = false;
      minKneeInAttempt = 180;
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
      repProgress,
      coachingHint,
      coachingSpeech,
    };
  };

  return { analyze, reset };
}
