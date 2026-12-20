import type { PoseLandmark } from './geometry';

/**
 * Per-landmark Exponential Moving Average (EMA) smoother to suppress 2D jitter
 * while keeping rep transitions responsive.
 */
export class LandmarkSmoother {
  private prev: PoseLandmark[] | null = null;
  private readonly alpha: number;

  constructor(alpha = 0.45) {
    this.alpha = Math.max(0.05, Math.min(1, alpha));
  }

  smooth(raw: PoseLandmark[]): PoseLandmark[] {
    if (!this.prev || this.prev.length !== raw.length) {
      this.prev = raw.map((lm) => ({ ...lm }));
      return this.prev.map((lm) => ({ ...lm }));
    }

    const a = this.alpha;
    const inv = 1 - a;
    const next: PoseLandmark[] = raw.map((lm, i) => {
      const p = this.prev![i];
      return {
        x: a * lm.x + inv * p.x,
        y: a * lm.y + inv * p.y,
        z: a * lm.z + inv * p.z,
        visibility: lm.visibility,
      };
    });

    this.prev = next;
    return next.map((lm) => ({ ...lm }));
  }

  reset(): void {
    this.prev = null;
  }
}
