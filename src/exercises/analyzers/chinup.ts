import {
  calculateAngle,
  calculateVerticalLean,
  getVisibility,
  hasRequiredVisibility,
  pickDominantSide,
  type PoseLandmark,
} from '../../vision/geometry';
import type { AnalyzerFrameResult, ExerciseAnalyzer, FormIssue } from '../types';

export function createChinupAnalyzer(): ExerciseAnalyzer {
  let state: 'down' | 'up' = 'down';
  let faultInCurrentRep = false;
  let prevHipX: number | null = null;

  const reset = () => {
    state = 'down';
    faultInCurrentRep = false;
    prevHipX = null;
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
    // Wrist should be above shoulder when hanging/pulling on a bar
    const handsAboveShoulders = w.y < s.y + 0.05;
    if (torsoLean > 40 || !handsAboveShoulders) {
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
    const issues: FormIssue[] = [];

    // 1. Detect kipping / leg swing (either hip flexion < 145° OR rapid horizontal hip sway)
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

    // 2. Detect shoulder shrugging toward ear (protects cervical nerve & left arm numbness)
    const torsoLen = Math.max(0.08, Math.abs(h.y - s.y));
    const hasEar = getVisibility(landmarks[ear]) >= 0.45;
    let shrugRatio = 1;
    if (hasEar) {
      const earToShoulder = s.y - landmarks[ear].y;
      shrugRatio = earToShoulder / torsoLen;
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

    if (state === 'down' && elbowAngle < 75) {
      state = 'up';
      faultInCurrentRep = hasDanger;
    } else if (state === 'up' && elbowAngle > 140) {
      repIncrement = 1;
      cleanRep = !faultInCurrentRep && !hasDanger;
      state = 'down';
      faultInCurrentRep = false;
    } else if (state === 'down' && elbowAngle < 150 && hasDanger) {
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
    };
  };

  return { analyze, reset };
}
