import { describe, expect, it } from 'vitest';
import {
  calculateAngle,
  calculateExtensionAngleAboveTorso,
  calculateSignedBodyDeviation,
  calculateVerticalLean,
  estimateKneeAngleFromThigh,
} from '../geometry';

describe('vision/geometry', () => {
  it('calculates interior angles accurately', () => {
    expect(calculateAngle({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })).toBeCloseTo(90, 1);
    expect(calculateAngle({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 })).toBeCloseTo(180, 1);
    expect(calculateAngle({ x: 1, y: 1 }, { x: 0, y: 0 }, { x: 1, y: -1 })).toBeCloseTo(90, 1);
  });

  it('computes direction-independent body sag and pike', () => {
    // Facing left (shoulder.x < ankle.x)
    const sagLeft = calculateSignedBodyDeviation(
      { x: 0.2, y: 0.5 },
      { x: 0.5, y: 0.65 }, // down (+y)
      { x: 0.8, y: 0.5 }
    );
    const pikeLeft = calculateSignedBodyDeviation(
      { x: 0.2, y: 0.5 },
      { x: 0.5, y: 0.35 }, // up (-y)
      { x: 0.8, y: 0.5 }
    );
    expect(sagLeft).toBeLessThan(-15);
    expect(pikeLeft).toBeGreaterThan(15);

    // Facing right (shoulder.x > ankle.x)
    const sagRight = calculateSignedBodyDeviation(
      { x: 0.8, y: 0.5 },
      { x: 0.5, y: 0.65 }, // down (+y)
      { x: 0.2, y: 0.5 }
    );
    const pikeRight = calculateSignedBodyDeviation(
      { x: 0.8, y: 0.5 },
      { x: 0.5, y: 0.35 }, // up (-y)
      { x: 0.2, y: 0.5 }
    );
    expect(sagRight).toBeCloseTo(sagLeft, 2);
    expect(pikeRight).toBeCloseTo(pikeLeft, 2);

    // Straight body
    const straight = calculateSignedBodyDeviation(
      { x: 0.2, y: 0.5 },
      { x: 0.5, y: 0.5 },
      { x: 0.8, y: 0.5 }
    );
    expect(Math.abs(straight)).toBeLessThan(0.01);
  });

  it('computes vertical lean correctly', () => {
    expect(calculateVerticalLean({ x: 0.5, y: 0.3 }, { x: 0.5, y: 0.6 })).toBeCloseTo(0, 1);
    expect(calculateVerticalLean({ x: 0.6, y: 0.3 }, { x: 0.5, y: 0.6 })).toBeGreaterThan(18);
    expect(calculateVerticalLean({ x: 0.8, y: 0.5 }, { x: 0.5, y: 0.5 })).toBeCloseTo(90, 1);
  });

  it('computes leg lift above torso in both left and right orientations', () => {
    // Facing left: shoulder left of hip, ankle right of hip
    const highLegLeft = calculateExtensionAngleAboveTorso(
      { x: 0.3, y: 0.5 },
      { x: 0.5, y: 0.5 },
      { x: 0.75, y: 0.4 } // raised toward ceiling (-y)
    );
    expect(highLegLeft).toBeGreaterThan(15);

    // Facing right: shoulder right of hip, ankle left of hip
    const highLegRight = calculateExtensionAngleAboveTorso(
      { x: 0.7, y: 0.5 },
      { x: 0.5, y: 0.5 },
      { x: 0.25, y: 0.4 } // raised toward ceiling (-y)
    );
    expect(highLegRight).toBeGreaterThan(15);
    expect(highLegRight).toBeCloseTo(highLegLeft, 2);

    // Neutral leg straight back
    const flatLeg = calculateExtensionAngleAboveTorso(
      { x: 0.3, y: 0.5 },
      { x: 0.5, y: 0.5 },
      { x: 0.75, y: 0.5 }
    );
    expect(Math.abs(flatLeg)).toBeLessThan(0.01);
  });

  it('estimates knee angle from thigh vector alone for close-range framing', () => {
    // Standing: thigh straight down
    expect(estimateKneeAngleFromThigh({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.8 })).toBeCloseTo(180, 1);
    // Parallel squat / wall sit: thigh horizontal
    expect(estimateKneeAngleFromThigh({ x: 0.35, y: 0.65 }, { x: 0.6, y: 0.65 })).toBeCloseTo(90, 1);
    // Deep squat: hip below knee
    expect(estimateKneeAngleFromThigh({ x: 0.35, y: 0.8 }, { x: 0.55, y: 0.65 })).toBeLessThan(65);
  });
});
