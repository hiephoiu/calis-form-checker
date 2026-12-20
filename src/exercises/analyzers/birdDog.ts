import {
  calculateAngle,
  calculateExtensionAngleAboveTorso,
  calculateHorizontalTilt,
  getVisibility,
  hasRequiredVisibility,
  type PoseLandmark,
} from '../../vision/geometry';
import { LM } from '../../vision/landmarks';
import type { AnalyzerFrameResult, ExerciseAnalyzer, FormIssue } from '../types';

export function createBirdDogAnalyzer(): ExerciseAnalyzer {
  const reset = () => {
    // Stateless isometric alignment check
  };

  const analyze = (landmarks: PoseLandmark[], _dtSec: number): AnalyzerFrameResult => {
    // Pick the leg that is more extended (higher hip-knee-ankle interior angle)
    const leftOk = hasRequiredVisibility(
      landmarks,
      [LM.LEFT_SHOULDER, LM.LEFT_HIP, LM.LEFT_KNEE, LM.LEFT_ANKLE],
      0.45
    );
    const rightOk = hasRequiredVisibility(
      landmarks,
      [LM.RIGHT_SHOULDER, LM.RIGHT_HIP, LM.RIGHT_KNEE, LM.RIGHT_ANKLE],
      0.45
    );

    if (!leftOk && !rightOk) {
      return {
        status: 'setup',
        primaryMetric: { label: 'Góc chân sau', value: '--' },
        angles: [],
        issues: [],
        repIncrement: 0,
        cleanRep: false,
        holdActive: false,
        phase: 'setup',
        visibilityOk: false,
        setupHint: 'Chưa thấy đủ vai – hông – chân. Đặt camera ngang thảm góc 90°.',
      };
    }

    const leftKneeAngle = leftOk
      ? calculateAngle(landmarks[LM.LEFT_HIP], landmarks[LM.LEFT_KNEE], landmarks[LM.LEFT_ANKLE])
      : 0;
    const rightKneeAngle = rightOk
      ? calculateAngle(
          landmarks[LM.RIGHT_HIP],
          landmarks[LM.RIGHT_KNEE],
          landmarks[LM.RIGHT_ANKLE]
        )
      : 0;

    const pickLeft = leftOk && (!rightOk || leftKneeAngle >= rightKneeAngle);
    const sIdx = pickLeft ? LM.LEFT_SHOULDER : LM.RIGHT_SHOULDER;
    const hIdx = pickLeft ? LM.LEFT_HIP : LM.RIGHT_HIP;
    const kIdx = pickLeft ? LM.LEFT_KNEE : LM.RIGHT_KNEE;
    const aIdx = pickLeft ? LM.LEFT_ANKLE : LM.RIGHT_ANKLE;

    const s = landmarks[sIdx];
    const h = landmarks[hIdx];
    const k = landmarks[kIdx];
    const a = landmarks[aIdx];

    // Quadruped guard: torso should be roughly horizontal
    const torsoTilt = calculateHorizontalTilt(s, h);
    if (torsoTilt > 40) {
      return {
        status: 'setup',
        primaryMetric: { label: 'Tư thế', value: 'Chống 4 điểm' },
        angles: [],
        issues: [],
        repIncrement: 0,
        cleanRep: false,
        holdActive: false,
        phase: 'setup',
        visibilityOk: true,
        setupHint: 'Hãy chống 4 điểm ngang màn hình để bắt đầu kiểm tra Bird-Dog.',
      };
    }

    const kneeAngle = pickLeft ? leftKneeAngle : rightKneeAngle;
    const legExtended = kneeAngle > 145 && getVisibility(a) >= 0.45;
    const liftAngle = calculateExtensionAngleAboveTorso(s, h, a);
    const issues: FormIssue[] = [];

    if (legExtended && liftAngle > 12) {
      issues.push({
        code: 'leg_too_high',
        label: 'Đá chân quá cao gây võng lưng',
        speech: 'Hạ chân ngang hông',
        severity: 'danger',
        joints: [
          [sIdx, hIdx],
          [hIdx, aIdx],
        ],
      });
    }

    const hasDanger = issues.some((i) => i.severity === 'danger');
    const holdActive = legExtended && !hasDanger && liftAngle >= -20 && liftAngle <= 12;
    const status = hasDanger ? 'danger' : holdActive ? 'good' : 'setup';

    return {
      status,
      primaryMetric: {
        label: legExtended ? 'Nâng chân' : 'Duỗi chân',
        value: legExtended ? `${liftAngle >= 0 ? '+' : ''}${Math.round(liftAngle)}°` : 'Chưa duỗi',
      },
      angles: [
        {
          jointIndex: hIdx,
          label: 'Lưng-chân',
          degrees: Math.abs(liftAngle),
          severity: hasDanger ? 'danger' : 'normal',
        },
        {
          jointIndex: kIdx,
          label: 'Gối',
          degrees: calculateAngle(h, k, a),
          severity: 'normal',
        },
      ],
      issues,
      repIncrement: 0,
      cleanRep: false,
      holdActive,
      phase: holdActive ? 'Giữ thăng bằng chuẩn' : legExtended ? 'Hạ chân ngang hông' : 'Duỗi 1 chân thẳng',
      visibilityOk: true,
    };
  };

  return { analyze, reset };
}
