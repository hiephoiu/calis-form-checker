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

export function createWallSitAnalyzer(): ExerciseAnalyzer {
  const reset = () => {
    // Stateless isometric check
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
        setupHint: 'Chưa thấy đủ vai – hông – gối. Đặt máy cách 1–1.5m góc ngang 90° sát tường.',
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

    if (kneeAngle > 150) {
      return {
        status: 'setup',
        primaryMetric: { label: 'Góc gối', value: `${Math.round(kneeAngle)}°` },
        angles: [
          {
            jointIndex: knee,
            label: 'Gối',
            degrees: kneeAngle,
            severity: 'normal',
          },
        ],
        issues: [],
        repIncrement: 0,
        cleanRep: false,
        holdActive: false,
        phase: 'setup',
        visibilityOk: true,
        setupHint: 'Tựa lưng sát tường và trượt hông xuống góc gối ~90° để bắt đầu đếm giờ.',
      };
    }

    const issues: FormIssue[] = [];

    if (torsoLean > 15) {
      issues.push({
        code: 'back_off_wall',
        label: 'Lưng rời tường / đổ người',
        speech: 'Áp sát lưng vào tường',
        severity: 'danger',
        joints: [[shoulder, hip]],
      });
    }

      if (kneeAngle > 110) {
        issues.push({
          code: 'hips_too_high',
          label: 'Ngồi hơi cao',
          speech: 'Hạ hông xuống gần vuông góc',
          severity: 'warning',
          joints: useAnkle
            ? [
                [hip, knee],
                [knee, ankle],
              ]
            : [[hip, knee]],
        });
      } else if (kneeAngle < 75) {
        issues.push({
          code: 'hips_too_low',
          label: 'Hông thấp quá 90°',
          speech: 'Nâng nhẹ hông ngang gối',
          severity: 'warning',
          joints: useAnkle
            ? [
                [hip, knee],
                [knee, ankle],
              ]
            : [[hip, knee]],
        });
      }

    const hasDanger = issues.some((i) => i.severity === 'danger');
    const hasWarning = issues.some((i) => i.severity === 'warning');
    const holdActive = !hasDanger && !hasWarning;
    const status = hasDanger ? 'danger' : hasWarning ? 'warning' : 'good';

    return {
      status,
      primaryMetric: { label: 'Góc gối', value: `${Math.round(kneeAngle)}°` },
      angles: [
        {
          jointIndex: knee,
          label: 'Gối',
          degrees: kneeAngle,
          severity: kneeAngle > 110 || kneeAngle < 75 ? 'warning' : 'normal',
        },
        {
          jointIndex: shoulder,
          label: 'Thân',
          degrees: torsoLean,
          severity: torsoLean > 15 ? 'danger' : 'normal',
        },
      ],
      issues,
      repIncrement: 0,
      cleanRep: false,
      holdActive,
      phase: holdActive ? 'Giữ chuẩn tựa tường' : 'Chỉnh lại tư thế',
      visibilityOk: true,
    };
  };

  return { analyze, reset };
}
