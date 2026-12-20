import { SKELETON_CONNECTIONS } from './landmarks';
import { getVisibility, type PoseLandmark } from './geometry';
import type { AnalyzerFrameResult } from '../exercises/types';

const STATUS_COLORS = {
  idle: '#94A3B8',
  setup: '#38BDF8',
  good: '#10B981',
  warning: '#F59E0B',
  danger: '#EF4444',
} as const;

/**
 * Draws the pose skeleton, highlights faulty segments, and renders upright
 * angle badges even when the video canvas is mirrored for the front camera.
 */
export function drawPoseOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  landmarks: PoseLandmark[],
  result: AnalyzerFrameResult,
  mirrored: boolean
): void {
  ctx.clearRect(0, 0, width, height);
  if (!landmarks || landmarks.length < 29) return;

  const mapX = (x: number) => (mirrored ? (1 - x) * width : x * width);
  const mapY = (y: number) => y * height;

  // Build lookup of fault-highlighted bone pairs
  const dangerPairs = new Set<string>();
  const warningPairs = new Set<string>();
  for (const issue of result.issues) {
    if (!issue.joints) continue;
    for (const [a, b] of issue.joints) {
      const k1 = `${a}-${b}`;
      const k2 = `${b}-${a}`;
      if (issue.severity === 'danger') {
        dangerPairs.add(k1);
        dangerPairs.add(k2);
      } else {
        warningPairs.add(k1);
        warningPairs.add(k2);
      }
    }
  }

  const baseColor = STATUS_COLORS[result.status];

  // Draw bones
  ctx.lineCap = 'round';
  for (const [a, b] of SKELETON_CONNECTIONS) {
    const la = landmarks[a];
    const lb = landmarks[b];
    if (!la || !lb) continue;
    if (getVisibility(la) < 0.35 || getVisibility(lb) < 0.35) continue;

    const key = `${a}-${b}`;
    const isDanger = dangerPairs.has(key);
    const isWarning = warningPairs.has(key);

    ctx.beginPath();
    ctx.moveTo(mapX(la.x), mapY(la.y));
    ctx.lineTo(mapX(lb.x), mapY(lb.y));

    if (isDanger) {
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 7;
      ctx.shadowColor = '#EF4444';
      ctx.shadowBlur = 14;
    } else if (isWarning) {
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 6;
      ctx.shadowColor = '#F59E0B';
      ctx.shadowBlur = 10;
    } else {
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = 3.5;
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
    }
    ctx.stroke();
  }
  ctx.shadowBlur = 0;

  // Draw joints
  for (let i = 7; i <= 28; i++) {
    const lm = landmarks[i];
    if (!lm || getVisibility(lm) < 0.35) continue;

    const cx = mapX(lm.x);
    const cy = mapY(lm.y);
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#0F172A';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#F8FAFC';
    ctx.stroke();
  }

  // Draw floating angle badges (always upright, never mirrored!)
  ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const badge of result.angles) {
    const lm = landmarks[badge.jointIndex];
    if (!lm || getVisibility(lm) < 0.4) continue;
    const x = mapX(lm.x);
    const y = mapY(lm.y) - 18;
    const text = `${Math.round(badge.degrees)}°`;
    const padX = 7;
    const tw = ctx.measureText(text).width;
    const bw = tw + padX * 2;
    const bh = 22;

    const clampedX = Math.max(bw / 2 + 4, Math.min(width - bw / 2 - 4, x));
    const clampedY = Math.max(bh / 2 + 4, Math.min(height - bh / 2 - 4, y));

    ctx.fillStyle =
      badge.severity === 'danger'
        ? 'rgba(220, 38, 38, 0.92)'
        : badge.severity === 'warning'
          ? 'rgba(217, 119, 6, 0.92)'
          : 'rgba(15, 23, 42, 0.82)';

    roundRect(ctx, clampedX - bw / 2, clampedY - bh / 2, bw, bh, 6);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(text, clampedX, clampedY);
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
