import {
  calculateHorizontalTilt,
  calculateSignedBodyDeviation,
  getVisibility,
  hasRequiredVisibility,
  pickDominantSide,
  type PoseLandmark,
} from '../../vision/geometry';
import type { AnalyzerFrameResult, ExerciseAnalyzer, FormIssue } from '../types';

export function createPlankAnalyzer(): ExerciseAnalyzer {
  const reset = () => {
    // Stateless isometric check
  };

  const analyze = (landmarks: PoseLandmark[], _dtSec: number): AnalyzerFrameResult => {
    const dom = pickDominantSide(landmarks);
    const { shoulder, hip, knee, ankle } = dom.indices;

    if (!hasRequiredVisibility(landmarks, [shoulder, hip, knee], 0.5)) {
      return {
        status: 'setup',
        primaryMetric: { label: 'Lệch lưng', value: '--' },
        angles: [],
        issues: [],
        repIncrement: 0,
        cleanRep: false,
        holdActive: false,
        phase: 'setup',
        visibilityOk: false,
        setupHint: 'Chưa thấy rõ vai – hông – gối. Đặt điện thoại ngang thảm góc 90°.',
      };
    }

    const useFullPlank = getVisibility(landmarks[ankle]) >= 0.5;
    const distalIdx = useFullPlank ? ankle : knee;
    const s = landmarks[shoulder];
    const h = landmarks[hip];
    const d = landmarks[distalIdx];

    const bodyTilt = calculateHorizontalTilt(s, d);
    if (bodyTilt > 38) {
      return {
        status: 'setup',
        primaryMetric: { label: 'Tư thế', value: 'Nằm ngang' },
        angles: [],
        issues: [],
        repIncrement: 0,
        cleanRep: false,
        holdActive: false,
        phase: 'setup',
        visibilityOk: true,
        setupHint: 'Hãy giữ người nằm ngang trên thảm để bắt đầu đếm giờ Plank.',
      };
    }

    const bodyDeviation = calculateSignedBodyDeviation(s, h, d);
    const issues: FormIssue[] = [];

    if (bodyDeviation < -12) {
      issues.push({
        code: 'lumbar_sag',
        label: 'Võng thắt lưng',
        speech: 'Võng lưng, siết bụng mông',
        severity: 'danger',
        joints: [
          [shoulder, hip],
          [hip, distalIdx],
        ],
      });
    } else if (bodyDeviation > 15) {
      issues.push({
        code: 'hip_pike',
        label: 'Mông nhô cao',
        speech: 'Hạ mông thẳng hàng',
        severity: 'warning',
        joints: [
          [shoulder, hip],
          [hip, distalIdx],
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
        label: useFullPlank ? 'Lệch lưng' : 'Lệch (Plank gối)',
        value: `${bodyDeviation >= 0 ? '+' : ''}${Math.round(bodyDeviation)}°`,
      },
      angles: [
        {
          jointIndex: hip,
          label: 'Hông',
          degrees: Math.abs(bodyDeviation),
          severity: hasDanger ? 'danger' : hasWarning ? 'warning' : 'normal',
        },
      ],
      issues,
      repIncrement: 0,
      cleanRep: false,
      holdActive,
      phase: holdActive ? 'Giữ form chuẩn' : 'Chỉnh lại hông',
      visibilityOk: true,
    };
  };

  return { analyze, reset };
}
