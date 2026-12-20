import {
  calculateHorizontalTilt,
  calculateSignedBodyDeviation,
  getVisibility,
  midpoint,
  type Point2D,
  type PoseLandmark,
} from '../../vision/geometry';
import { LM } from '../../vision/landmarks';
import type { AnalyzerFrameResult, ExerciseAnalyzer, FormIssue } from '../types';

interface ResolvedPoint {
  point: Point2D;
  idx: number;
}

function resolvePair(
  landmarks: PoseLandmark[],
  leftIdx: number,
  rightIdx: number,
  minVis = 0.45
): ResolvedPoint | null {
  if (!landmarks || landmarks.length < 29) return null;
  const l = landmarks[leftIdx];
  const r = landmarks[rightIdx];
  const lOk = Boolean(l) && getVisibility(l) >= minVis;
  const rOk = Boolean(r) && getVisibility(r) >= minVis;

  if (lOk && rOk) {
    return {
      point: midpoint(l, r),
      idx: getVisibility(l) >= getVisibility(r) ? leftIdx : rightIdx,
    };
  }
  if (lOk) return { point: { x: l.x, y: l.y }, idx: leftIdx };
  if (rOk) return { point: { x: r.x, y: r.y }, idx: rightIdx };
  return null;
}

export function createSidePlankAnalyzer(): ExerciseAnalyzer {
  const reset = () => {
    // Stateless isometric check
  };

  const analyze = (landmarks: PoseLandmark[], _dtSec: number): AnalyzerFrameResult => {
    const shoulderPair = resolvePair(landmarks, LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER);
    const hipPair = resolvePair(landmarks, LM.LEFT_HIP, LM.RIGHT_HIP);
    const kneePair = resolvePair(landmarks, LM.LEFT_KNEE, LM.RIGHT_KNEE);
    const anklePair = resolvePair(landmarks, LM.LEFT_ANKLE, LM.RIGHT_ANKLE);

    if (!shoulderPair || !hipPair || !kneePair) {
      return {
        status: 'setup',
        primaryMetric: { label: 'Lệch hông', value: '--' },
        angles: [],
        issues: [],
        repIncrement: 0,
        cleanRep: false,
        holdActive: false,
        phase: 'setup',
        visibilityOk: false,
        setupHint:
          'Đặt camera chính diện mặt trước/sau, cách ~2m để thấy toàn thân nằm nghiêng.',
      };
    }

    const distalPair = anklePair ?? kneePair;
    const sPt = shoulderPair.point;
    const hPt = hipPair.point;
    const dPt = distalPair.point;

    if (calculateHorizontalTilt(sPt, dPt) > 42) {
      return {
        status: 'setup',
        primaryMetric: { label: 'Tư thế', value: 'Nằm nghiêng' },
        angles: [],
        issues: [],
        repIncrement: 0,
        cleanRep: false,
        holdActive: false,
        phase: 'setup',
        visibilityOk: true,
        setupHint: 'Nằm nghiêng tựa khuỷu tay ngang màn hình để bắt đầu đếm giờ Side Plank.',
      };
    }

    const dev = calculateSignedBodyDeviation(sPt, hPt, dPt);
    const issues: FormIssue[] = [];

    if (dev < -10) {
      issues.push({
        code: 'hip_sag',
        label: 'Sệ hông xuống sàn',
        speech: 'Nâng hông thẳng hàng',
        severity: 'danger',
        joints: [
          [shoulderPair.idx, hipPair.idx],
          [hipPair.idx, distalPair.idx],
        ],
      });
    } else if (dev > 16) {
      issues.push({
        code: 'hip_too_high',
        label: 'Đẩy hông quá cao',
        speech: 'Hạ nhẹ hông thẳng người',
        severity: 'warning',
        joints: [
          [shoulderPair.idx, hipPair.idx],
          [hipPair.idx, distalPair.idx],
        ],
      });
    }

    const hasDanger = issues.some((i) => i.severity === 'danger');
    const hasWarning = issues.some((i) => i.severity === 'warning');
    const holdActive = !hasDanger && !hasWarning;
    const status = hasDanger ? 'danger' : hasWarning ? 'warning' : 'good';

    return {
      status,
      primaryMetric: {
        label: anklePair ? 'Lệch hông' : 'Lệch (Plank gối)',
        value: `${dev >= 0 ? '+' : ''}${Math.round(dev)}°`,
      },
      angles: [
        {
          jointIndex: hipPair.idx,
          label: 'Hông',
          degrees: Math.abs(dev),
          severity: hasDanger ? 'danger' : hasWarning ? 'warning' : 'normal',
        },
      ],
      issues,
      repIncrement: 0,
      cleanRep: false,
      holdActive,
      phase: holdActive ? 'Giữ hông thẳng chuẩn' : 'Chỉnh lại hông',
      visibilityOk: true,
    };
  };

  return { analyze, reset };
}
