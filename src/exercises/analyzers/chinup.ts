import {
  calculateAngle,
  calculateVerticalLean,
  getVisibility,
  hasRequiredVisibility,
  pickDominantSide,
  type PoseLandmark,
} from '../../vision/geometry';
import type { AnalyzerFrameResult, ExerciseAnalyzer, FormIssue } from '../types';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function createChinupAnalyzer(): ExerciseAnalyzer {
  let state: 'down' | 'up' = 'down';
  let faultInCurrentRep = false;
  let prevHipX: number | null = null;
  let minElbowInAttempt = 180;

  const reset = () => {
    state = 'down';
    faultInCurrentRep = false;
    prevHipX = null;
    minElbowInAttempt = 180;
  };

  const analyze = (landmarks: PoseLandmark[], dtSec: number): AnalyzerFrameResult => {
    const dom = pickDominantSide(landmarks);
    const { ear, shoulder, elbow, wrist, hip, knee } = dom.indices;

    if (!hasRequiredVisibility(landmarks, [shoulder, elbow, wrist, hip, knee], 0.5)) {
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
        setupHint: 'Chưa thấy rõ vai – tay – hông – gối. Đặt camera góc nghiêng 90° thấy xà và đùi.',
      };
    }

    const s = landmarks[shoulder];
    const e = landmarks[elbow];
    const w = landmarks[wrist];
    const h = landmarks[hip];
    const k = landmarks[knee];

    const torsoLean = calculateVerticalLean(s, h);
    // Keep tracking active even when shoulders rise above wrists at the top of a chin-up
    const handsAboveHips = w.y < h.y;
    if (torsoLean > 45 || !handsAboveHips) {
      prevHipX = h.x;
      return {
        status: 'setup',
        primaryMetric: { label: 'Tư thế', value: 'Nắm xà' },
        angles: [],
        issues: [],
        repIncrement: 0,
        cleanRep: false,
        holdActive: false,
        phase: 'setup',
        visibilityOk: true,
        setupHint: 'Hãy nắm xà (ngửa lòng bàn tay) để bắt đầu theo dõi Chin-up.',
      };
    }

    const elbowAngle = calculateAngle(s, e, w);
    const hipAngle = calculateAngle(s, h, k);
    const repProgress = clamp01((150 - elbowAngle) / (150 - 95));
    const issues: FormIssue[] = [];

    const hipSpeedX = prevHipX !== null && dtSec > 0.005 ? Math.abs(h.x - prevHipX) / dtSec : 0;
    prevHipX = h.x;

    if (hipAngle < 145 || hipSpeedX > 0.85) {
      issues.push({
        code: 'leg_kipping',
        label: 'Vung chân / giật lưng',
        speech: 'Giữ thân và chân thẳng',
        severity: 'danger',
        joints: [
          [shoulder, hip],
          [hip, knee],
        ],
      });
    }

    const torsoLen = Math.max(0.08, Math.abs(h.y - s.y));
    const hasEar = getVisibility(landmarks[ear]) >= 0.45;
    if (hasEar) {
      const earToShoulder = s.y - landmarks[ear].y;
      const shrugRatio = earToShoulder / torsoLen;
      if (shrugRatio < 0.14) {
        issues.push({
          code: 'shoulder_shrug',
          label: 'Rụt vai sát tai',
          speech: 'Hạ vai xuống xa tai',
          severity: 'warning',
          joints: [[ear, shoulder]],
        });
      }
    }

    const hasDanger = issues.some((i) => i.severity === 'danger');
    const hasWarning = issues.some((i) => i.severity === 'warning');
    if (hasDanger && state === 'up') {
      faultInCurrentRep = true;
    }

    let repIncrement = 0;
    let cleanRep = false;
    let coachingHint: string | undefined;
    let coachingSpeech: string | undefined;

    if (state === 'down') {
      if (elbowAngle < minElbowInAttempt) {
        minElbowInAttempt = elbowAngle;
      }
      if (elbowAngle <= 95) {
        state = 'up';
        faultInCurrentRep = hasDanger;
        minElbowInAttempt = 180;
      } else if (elbowAngle >= 142 && minElbowInAttempt >= 96 && minElbowInAttempt <= 125) {
        coachingHint = 'Kéo cằm cao thêm chút nữa';
        coachingSpeech = 'Kéo cao thêm chút';
        minElbowInAttempt = 180;
        faultInCurrentRep = false;
      } else if (elbowAngle < 142 && hasDanger) {
        faultInCurrentRep = true;
      } else if (elbowAngle >= 142) {
        minElbowInAttempt = 180;
      }
    } else if (state === 'up' && elbowAngle >= 142) {
      repIncrement = 1;
      cleanRep = !faultInCurrentRep && !hasDanger;
      state = 'down';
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
          label: 'Hông',
          degrees: hipAngle,
          severity: hipAngle < 145 ? 'danger' : 'normal',
        },
      ],
      issues,
      repIncrement,
      cleanRep,
      holdActive: false,
      phase: state === 'up' ? 'Đỉnh xà / Hạ chậm' : 'Treo / Kéo lên',
      visibilityOk: true,
      repProgress,
      coachingHint,
      coachingSpeech,
    };
  };

  return { analyze, reset };
}
