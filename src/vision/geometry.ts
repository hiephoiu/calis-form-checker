import { LEFT_SIDE, RIGHT_SIDE, type SideLandmarks } from './landmarks';

export interface Point2D {
  x: number;
  y: number;
}

export interface PoseLandmark extends Point2D {
  z: number;
  visibility?: number;
}

/**
 * Returns the interior angle at vertex `b` (in degrees, [0, 180]).
 */
export function calculateAngle(a: Point2D, b: Point2D, c: Point2D): number {
  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;

  const magBA = Math.hypot(bax, bay);
  const magBC = Math.hypot(bcx, bcy);
  if (magBA < 1e-6 || magBC < 1e-6) {
    return 180;
  }

  const cosTheta = Math.max(-1, Math.min(1, (bax * bcx + bay * bcy) / (magBA * magBC)));
  return (Math.acos(cosTheta) * 180) / Math.PI;
}

/**
 * Returns the signed deviation (in degrees) of the middle joint `hip` from the
 * straight line connecting `shoulder` and `distal` (ankle or knee).
 *
 * Coordinate system: image coords where +x is right and +y is DOWN (toward floor).
 * Sign convention (independent of whether the person faces left or right):
 *   - 0°: perfectly straight line
 *   - negative (< 0°): hip is BELOW the shoulder->distal line (sagging toward floor)
 *   - positive (> 0°): hip is ABOVE the shoulder->distal line (piking / arching toward ceiling)
 */
export function calculateSignedBodyDeviation(
  shoulder: Point2D,
  hip: Point2D,
  distal: Point2D
): number {
  const interior = calculateAngle(shoulder, hip, distal);
  const magnitude = 180 - interior;

  const dx = distal.x - shoulder.x;
  const dy = distal.y - shoulder.y;
  const lineLen = Math.hypot(dx, dy);
  if (lineLen < 1e-6) {
    return 0;
  }

  // Expected y on the shoulder->distal line at x = hip.x (when non-vertical).
  // Use perpendicular signed distance to the line, oriented so "up" (-y) is positive.
  // Normal pointing upward relative to line shoulder->distal:
  // If distal.x >= shoulder.x, upward normal is (dy, -dx) / lineLen (since -dx <= 0 -> points -y).
  // If distal.x < shoulder.x, flip sign so normal still points -y.
  const cross = dx * (hip.y - shoulder.y) - dy * (hip.x - shoulder.x);
  // Wait: if distal is to the right (dx > 0, dy ~ 0), a sagging hip has hip.y > shoulder.y -> cross > 0.
  // Flipping when dx < 0 keeps "sag" negative and "pike/up" positive in both orientations.
  const directionFactor = dx >= 0 ? -1 : 1;
  const signedDist = (cross * directionFactor) / lineLen;

  if (Math.abs(signedDist) < 1e-6) {
    return 0;
  }
  return signedDist >= 0 ? magnitude : -magnitude;
}

/**
 * Angle in degrees between the torso vector (hip -> shoulder) and straight vertical up (0, -1).
 * 0° = perfectly upright, 90° = completely horizontal.
 */
export function calculateVerticalLean(shoulder: Point2D, hip: Point2D): number {
  const vx = shoulder.x - hip.x;
  const vy = shoulder.y - hip.y;
  const mag = Math.hypot(vx, vy);
  if (mag < 1e-6) {
    return 0;
  }
  // Dot with (0, -1) is -vy
  const cosTheta = Math.max(-1, Math.min(1, -vy / mag));
  return (Math.acos(cosTheta) * 180) / Math.PI;
}

/**
 * Estimates knee flexion angle (matching `calculateAngle(hip, knee, ankle)` range)
 * from the thigh vector alone when the ankle is cropped out of frame at 1–1.5m.
 * - Vertical thigh straight down (standing): ~180°
 * - Horizontal thigh (parallel squat / wall sit): ~90°
 * - Hip dropped below knee (deep squat): < 90°
 */
export function estimateKneeAngleFromThigh(hip: Point2D, knee: Point2D): number {
  const vx = knee.x - hip.x;
  const vy = knee.y - hip.y;
  const mag = Math.hypot(vx, vy);
  if (mag < 1e-6) {
    return 180;
  }
  // Dot product with straight down (0, +1) is vy
  const cosFromDown = Math.max(-1, Math.min(1, vy / mag));
  const angleFromDown = (Math.acos(cosFromDown) * 180) / Math.PI;
  return 180 - angleFromDown;
}

/**
 * Angle in degrees between the segment (a -> b) and horizontal axis.
 * 0° = horizontal, 90° = vertical.
 */
export function calculateHorizontalTilt(a: Point2D, b: Point2D): number {
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  if (dx < 1e-6 && dy < 1e-6) return 0;
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

/**
 * Signed angle (in degrees) of a ray (b -> c) relative to the continuation of ray (a -> b).
 * Used for Bird-Dog to tell whether the extended leg rises above the torso line toward the ceiling.
 * Negative = leg below torso line, Positive = leg kicked ABOVE torso line toward ceiling (-y).
 */
export function calculateExtensionAngleAboveTorso(
  shoulder: Point2D,
  hip: Point2D,
  ankle: Point2D
): number {
  // Torso continuation vector: hip - shoulder
  const tx = hip.x - shoulder.x;
  const ty = hip.y - shoulder.y;
  // Leg vector: ankle - hip
  const lx = ankle.x - hip.x;
  const ly = ankle.y - hip.y;

  const tLen = Math.hypot(tx, ty);
  const lLen = Math.hypot(lx, ly);
  if (tLen < 1e-6 || lLen < 1e-6) return 0;

  const dot = Math.max(-1, Math.min(1, (tx * lx + ty * ly) / (tLen * lLen)));
  const magnitude = (Math.acos(dot) * 180) / Math.PI;

  // Cross product (t x l) = tx*ly - ty*lx
  // When facing right (shoulder.x > hip.x, so tx < 0, ty ~ 0), leg rising up (-y => ly < 0) gives tx*ly > 0.
  // When facing left (shoulder.x < hip.x, so tx > 0, ty ~ 0), leg rising up (-y => ly < 0) gives tx*ly < 0.
  const cross = tx * ly - ty * lx;
  const sign = tx < 0 ? (cross >= 0 ? 1 : -1) : cross <= 0 ? 1 : -1;
  return magnitude * sign;
}

export function getVisibility(landmark: PoseLandmark | undefined): number {
  return landmark?.visibility ?? 1;
}

export function hasRequiredVisibility(
  landmarks: PoseLandmark[],
  indices: readonly number[],
  minVis = 0.5
): boolean {
  if (!landmarks || landmarks.length < 29) return false;
  return indices.every((idx) => {
    const lm = landmarks[idx];
    return Boolean(lm) && getVisibility(lm) >= minVis;
  });
}

export function pickDominantSide(landmarks: PoseLandmark[]): SideLandmarks {
  const sumVis = (side: SideLandmarks) => {
    const { shoulder, elbow, wrist, hip, knee, ankle } = side.indices;
    return [shoulder, elbow, wrist, hip, knee, ankle].reduce(
      (acc, i) => acc + getVisibility(landmarks[i]),
      0
    );
  };
  return sumVis(LEFT_SIDE) >= sumVis(RIGHT_SIDE) ? LEFT_SIDE : RIGHT_SIDE;
}

export function midpoint(a: Point2D, b: Point2D): Point2D {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
