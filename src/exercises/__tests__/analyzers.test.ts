import { describe, expect, it } from 'vitest';
import { numberToVietnamese } from '../../audio/feedbackEngine';
import type { PoseLandmark } from '../../vision/geometry';
import { LM } from '../../vision/landmarks';
import { createBirdDogAnalyzer } from '../analyzers/birdDog';
import { createChinupAnalyzer } from '../analyzers/chinup';
import { createGluteBridgeAnalyzer } from '../analyzers/gluteBridge';
import { createPlankAnalyzer } from '../analyzers/plank';
import { createPushupAnalyzer } from '../analyzers/pushup';
import { createSidePlankAnalyzer } from '../analyzers/sidePlank';
import { createSplitSquatAnalyzer } from '../analyzers/splitSquat';
import { createSquatAnalyzer } from '../analyzers/squat';
import { createWallSitAnalyzer } from '../analyzers/wallSit';

function makeEmptyPose(defaultVis = 0.0): PoseLandmark[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: defaultVis }));
}

function setPt(
  pose: PoseLandmark[],
  idx: number,
  x: number,
  y: number,
  visibility = 0.99
): void {
  pose[idx] = { x, y, z: 0, visibility };
}

describe('exercise analyzers', () => {
  it('returns setup state when required landmarks have low visibility', () => {
    const lowVis = makeEmptyPose(0.1);
    const analyzers = [
      createPushupAnalyzer(),
      createPlankAnalyzer(),
      createSplitSquatAnalyzer(),
      createGluteBridgeAnalyzer(),
      createBirdDogAnalyzer(),
      createChinupAnalyzer(),
      createSquatAnalyzer(),
      createWallSitAnalyzer(),
      createSidePlankAnalyzer(),
    ];
    for (const analyzer of analyzers) {
      const res = analyzer.analyze(lowVis, 0.033);
      expect(res.visibilityOk).toBe(false);
      expect(res.status).toBe('setup');
    }
  });

  it('pushup counts a clean rep and detects lumbar sag & hip pike', () => {
    const analyzer = createPushupAnalyzer();

    const makePushupFrame = (elbowBent: boolean, hipY: number) => {
      const p = makeEmptyPose(0.1);
      // Left side visible, facing left
      setPt(p, LM.LEFT_SHOULDER, 0.25, elbowBent ? 0.62 : 0.48);
      setPt(p, LM.LEFT_ELBOW, elbowBent ? 0.36 : 0.25, elbowBent ? 0.58 : 0.64);
      setPt(p, LM.LEFT_WRIST, 0.25, 0.78);
      setPt(p, LM.LEFT_HIP, 0.52, hipY);
      setPt(p, LM.LEFT_ANKLE, 0.8, elbowBent ? 0.62 : 0.48);
      return p;
    };

    // Start up -> down -> up (straight body)
    analyzer.analyze(makePushupFrame(false, 0.48), 0.033);
    const downRes = analyzer.analyze(makePushupFrame(true, 0.62), 0.033);
    expect(downRes.status).toBe('good');
    const upRes = analyzer.analyze(makePushupFrame(false, 0.48), 0.033);
    expect(upRes.repIncrement).toBe(1);
    expect(upRes.cleanRep).toBe(true);

    // Lumbar sag
    const sagRes = analyzer.analyze(makePushupFrame(false, 0.66), 0.033);
    expect(sagRes.status).toBe('danger');
    expect(sagRes.issues.some((i) => i.code === 'lumbar_sag')).toBe(true);

    // Hip pike
    const pikeRes = analyzer.analyze(makePushupFrame(false, 0.3), 0.033);
    expect(pikeRes.status).toBe('warning');
    expect(pikeRes.issues.some((i) => i.code === 'hip_pike')).toBe(true);
  });

  it('plank ticks holdActive on straight alignment and stops on sag', () => {
    const analyzer = createPlankAnalyzer();
    const makePlank = (hipY: number) => {
      const p = makeEmptyPose(0.1);
      setPt(p, LM.RIGHT_SHOULDER, 0.2, 0.5);
      setPt(p, LM.RIGHT_HIP, 0.5, hipY);
      setPt(p, LM.RIGHT_KNEE, 0.68, 0.5);
      setPt(p, LM.RIGHT_ANKLE, 0.82, 0.5);
      return p;
    };

    const good = analyzer.analyze(makePlank(0.5), 0.033);
    expect(good.status).toBe('good');
    expect(good.holdActive).toBe(true);

    const sag = analyzer.analyze(makePlank(0.68), 0.033);
    expect(sag.status).toBe('danger');
    expect(sag.holdActive).toBe(false);
    expect(sag.issues.some((i) => i.code === 'lumbar_sag')).toBe(true);
  });

  it('split squat flags forward torso lean and counts clean reps', () => {
    const analyzer = createSplitSquatAnalyzer();
    const makeFrame = (shoulderX: number, kneeBent: boolean) => {
      const p = makeEmptyPose(0.1);
      setPt(p, LM.LEFT_SHOULDER, shoulderX, 0.25);
      setPt(p, LM.LEFT_HIP, 0.5, 0.55);
      setPt(p, LM.LEFT_KNEE, kneeBent ? 0.68 : 0.52, kneeBent ? 0.55 : 0.75);
      setPt(p, LM.LEFT_ANKLE, kneeBent ? 0.68 : 0.52, kneeBent ? 0.88 : 0.92);
      return p;
    };

    // Clean rep
    analyzer.analyze(makeFrame(0.5, false), 0.033);
    analyzer.analyze(makeFrame(0.5, true), 0.033);
    const done = analyzer.analyze(makeFrame(0.5, false), 0.033);
    expect(done.repIncrement).toBe(1);
    expect(done.cleanRep).toBe(true);

    // Forward lean > 18°
    const lean = analyzer.analyze(makeFrame(0.66, true), 0.033);
    expect(lean.status).toBe('danger');
    expect(lean.issues.some((i) => i.code === 'torso_lean')).toBe(true);
  });

  it('glute bridge flags hyperextension and counts clean reps', () => {
    const analyzer = createGluteBridgeAnalyzer();
    const makeBridge = (hipY: number) => {
      const p = makeEmptyPose(0.1);
      setPt(p, LM.LEFT_SHOULDER, 0.2, 0.75);
      setPt(p, LM.LEFT_HIP, 0.45, hipY);
      setPt(p, LM.LEFT_KNEE, 0.7, 0.55);
      return p;
    };

    // Start low -> straight peak (y = 0.65) -> return low
    analyzer.analyze(makeBridge(0.85), 0.033);
    const peak = analyzer.analyze(makeBridge(0.65), 0.033);
    expect(peak.status).toBe('good');
    const backDown = analyzer.analyze(makeBridge(0.86), 0.033);
    expect(backDown.repIncrement).toBe(1);
    expect(backDown.cleanRep).toBe(true);

    // Hyperextension: hip pushed high past shoulder-knee line
    const hyper = analyzer.analyze(makeBridge(0.5), 0.033);
    expect(hyper.status).toBe('danger');
    expect(hyper.issues.some((i) => i.code === 'lumbar_hyperextension')).toBe(true);
  });

  it('bird-dog holds valid extended leg and flags leg kicked too high', () => {
    const analyzer = createBirdDogAnalyzer();
    const makeBirdDog = (ankleY: number) => {
      const p = makeEmptyPose(0.1);
      setPt(p, LM.LEFT_SHOULDER, 0.25, 0.5);
      setPt(p, LM.LEFT_HIP, 0.5, 0.5);
      setPt(p, LM.LEFT_KNEE, 0.65, (0.5 + ankleY) / 2);
      setPt(p, LM.LEFT_ANKLE, 0.8, ankleY);
      return p;
    };

    const good = analyzer.analyze(makeBirdDog(0.5), 0.033);
    expect(good.status).toBe('good');
    expect(good.holdActive).toBe(true);

    const tooHigh = analyzer.analyze(makeBirdDog(0.32), 0.033);
    expect(tooHigh.status).toBe('danger');
    expect(tooHigh.holdActive).toBe(false);
    expect(tooHigh.issues.some((i) => i.code === 'leg_too_high')).toBe(true);
  });

  it('chinup detects kipping, shoulder shrugging, and counts clean reps', () => {
    const analyzer = createChinupAnalyzer();
    const makeChinup = (
      elbowBent: boolean,
      kneeX: number,
      earY: number,
      hipX = 0.5
    ) => {
      const p = makeEmptyPose(0.1);
      setPt(p, LM.LEFT_EAR, 0.5, earY);
      setPt(p, LM.LEFT_SHOULDER, 0.5, 0.3);
      setPt(p, LM.LEFT_ELBOW, elbowBent ? 0.65 : 0.52, elbowBent ? 0.34 : 0.2);
      setPt(p, LM.LEFT_WRIST, 0.5, 0.12);
      setPt(p, LM.LEFT_HIP, hipX, 0.6);
      setPt(p, LM.LEFT_KNEE, kneeX, 0.85);
      return p;
    };

    // Clean rep
    analyzer.analyze(makeChinup(false, 0.5, 0.2), 0.033);
    analyzer.analyze(makeChinup(true, 0.5, 0.2), 0.033);
    const done = analyzer.analyze(makeChinup(false, 0.5, 0.2), 0.033);
    expect(done.repIncrement).toBe(1);
    expect(done.cleanRep).toBe(true);

    // Kipping (bent hip)
    const kip = analyzer.analyze(makeChinup(true, 0.72, 0.2), 0.033);
    expect(kip.status).toBe('danger');
    expect(kip.issues.some((i) => i.code === 'leg_kipping')).toBe(true);

    // Shoulder shrug (ear very close to shoulder: (0.3 - 0.28)/0.3 = 0.067 < 0.14)
    const shrug = analyzer.analyze(makeChinup(true, 0.5, 0.28), 0.033);
    expect(shrug.status).toBe('warning');
    expect(shrug.issues.some((i) => i.code === 'shoulder_shrug')).toBe(true);
  });

  it('squat counts clean parallel rep and flags excessive lean & butt-wink depth', () => {
    const analyzer = createSquatAnalyzer();
    const makeStanding = () => {
      const p = makeEmptyPose(0.1);
      setPt(p, LM.LEFT_SHOULDER, 0.5, 0.22);
      setPt(p, LM.LEFT_HIP, 0.5, 0.5);
      setPt(p, LM.LEFT_KNEE, 0.5, 0.72);
      setPt(p, LM.LEFT_ANKLE, 0.5, 0.94);
      return p;
    };
    const makeParallel = (shoulderX = 0.45, hipY = 0.68, hipX = 0.35) => {
      const p = makeEmptyPose(0.1);
      setPt(p, LM.LEFT_SHOULDER, shoulderX, 0.38);
      setPt(p, LM.LEFT_HIP, hipX, hipY);
      setPt(p, LM.LEFT_KNEE, 0.55, 0.68);
      setPt(p, LM.LEFT_ANKLE, 0.55, 0.92);
      return p;
    };

    // Clean parallel rep (kneeAngle = 90°, torsoLean ≈ 18.4°)
    analyzer.analyze(makeStanding(), 0.033);
    const down = analyzer.analyze(makeParallel(0.45, 0.68, 0.35), 0.033);
    expect(down.status).toBe('good');
    const done = analyzer.analyze(makeStanding(), 0.033);
    expect(done.repIncrement).toBe(1);
    expect(done.cleanRep).toBe(true);

    // Excessive forward lean (> 35°)
    const lean = analyzer.analyze(makeParallel(0.6, 0.68, 0.35), 0.033);
    expect(lean.status).toBe('danger');
    expect(lean.issues.some((i) => i.code === 'excessive_lean')).toBe(true);

    // Unsafe deep squat / butt-wink (kneeAngle ≈ 40° < 65°)
    const deep = analyzer.analyze(makeParallel(0.5, 0.8, 0.45), 0.033);
    expect(deep.status).toBe('danger');
    expect(deep.issues.some((i) => i.code === 'too_deep_buttwink')).toBe(true);
  });

  it('wall sit holds at 90°, pauses on setup, lean off wall, or high hips', () => {
    const analyzer = createWallSitAnalyzer();
    const makeStanding = () => {
      const p = makeEmptyPose(0.1);
      setPt(p, LM.LEFT_SHOULDER, 0.35, 0.2);
      setPt(p, LM.LEFT_HIP, 0.35, 0.5);
      setPt(p, LM.LEFT_KNEE, 0.35, 0.72);
      setPt(p, LM.LEFT_ANKLE, 0.35, 0.94);
      return p;
    };
    const makeWallSit = (shoulderX: number, hipY: number) => {
      const p = makeEmptyPose(0.1);
      setPt(p, LM.LEFT_SHOULDER, shoulderX, 0.35);
      setPt(p, LM.LEFT_HIP, 0.35, hipY);
      setPt(p, LM.LEFT_KNEE, 0.6, 0.65);
      setPt(p, LM.LEFT_ANKLE, 0.6, 0.9);
      return p;
    };

    const setup = analyzer.analyze(makeStanding(), 0.033);
    expect(setup.status).toBe('setup');
    expect(setup.holdActive).toBe(false);

    const good = analyzer.analyze(makeWallSit(0.35, 0.65), 0.033);
    expect(good.status).toBe('good');
    expect(good.holdActive).toBe(true);

    const lean = analyzer.analyze(makeWallSit(0.48, 0.65), 0.033);
    expect(lean.status).toBe('danger');
    expect(lean.holdActive).toBe(false);
    expect(lean.issues.some((i) => i.code === 'back_off_wall')).toBe(true);

    const high = analyzer.analyze(makeWallSit(0.35, 0.5), 0.033);
    expect(high.status).toBe('warning');
    expect(high.holdActive).toBe(false);
    expect(high.issues.some((i) => i.code === 'hips_too_high')).toBe(true);
  });

  it('side plank works on both sides, flags sag/pike, and falls back to knee plank', () => {
    const analyzer = createSidePlankAnalyzer();
    const makeSidePlank = (
      shoulderX: number,
      ankleX: number,
      hipY: number,
      ankleVis = 0.95
    ) => {
      const p = makeEmptyPose(0.1);
      setPt(p, LM.LEFT_SHOULDER, shoulderX, 0.5);
      setPt(p, LM.RIGHT_SHOULDER, shoulderX, 0.44);
      setPt(p, LM.LEFT_HIP, 0.5, hipY);
      setPt(p, LM.RIGHT_HIP, 0.5, hipY - 0.04);
      const kneeX = shoulderX < ankleX ? 0.68 : 0.32;
      setPt(p, LM.LEFT_KNEE, kneeX, 0.5);
      setPt(p, LM.RIGHT_KNEE, kneeX, 0.46);
      setPt(p, LM.LEFT_ANKLE, ankleX, 0.5, ankleVis);
      setPt(p, LM.RIGHT_ANKLE, ankleX, 0.46, ankleVis);
      return p;
    };

    // Left-facing straight
    const goodLeft = analyzer.analyze(makeSidePlank(0.2, 0.8, 0.5), 0.033);
    expect(goodLeft.status).toBe('good');
    expect(goodLeft.holdActive).toBe(true);

    // Left-facing sag
    const sagLeft = analyzer.analyze(makeSidePlank(0.2, 0.8, 0.64), 0.033);
    expect(sagLeft.status).toBe('danger');
    expect(sagLeft.holdActive).toBe(false);
    expect(sagLeft.issues.some((i) => i.code === 'hip_sag')).toBe(true);

    // Left-facing too high
    const highLeft = analyzer.analyze(makeSidePlank(0.2, 0.8, 0.35), 0.033);
    expect(highLeft.status).toBe('warning');
    expect(highLeft.holdActive).toBe(false);
    expect(highLeft.issues.some((i) => i.code === 'hip_too_high')).toBe(true);

    // Right-facing sag (symmetry check)
    const sagRight = analyzer.analyze(makeSidePlank(0.8, 0.2, 0.64), 0.033);
    expect(sagRight.status).toBe('danger');
    expect(sagRight.issues.some((i) => i.code === 'hip_sag')).toBe(true);

    // Knee side plank fallback when ankles not visible
    const kneeGood = analyzer.analyze(makeSidePlank(0.2, 0.8, 0.5, 0.1), 0.033);
    expect(kneeGood.status).toBe('good');
    expect(kneeGood.holdActive).toBe(true);
    expect(kneeGood.primaryMetric.label).toBe('Lệch (Plank gối)');
  });

  it('emits repProgress and shallow-rep coaching hint without counting incomplete reps', () => {
    // Push-up shallow dip (~120° elbow) -> return up (>= 148°)
    const pushup = createPushupAnalyzer();
    const makePushup = (elbowX: number, elbowY: number, shoulderY: number) => {
      const p = makeEmptyPose(0.1);
      setPt(p, LM.LEFT_SHOULDER, 0.25, shoulderY);
      setPt(p, LM.LEFT_ELBOW, elbowX, elbowY);
      setPt(p, LM.LEFT_WRIST, 0.25, 0.78);
      setPt(p, LM.LEFT_HIP, 0.52, shoulderY);
      setPt(p, LM.LEFT_ANKLE, 0.8, shoulderY);
      return p;
    };

    const topPushup = pushup.analyze(makePushup(0.25, 0.64, 0.48), 0.033);
    expect(topPushup.repProgress).toBeLessThan(0.1);

    // Dip elbow angle ~124° (shoulder=(0.25,0.55), elbow=(0.31,0.65), wrist=(0.25,0.78))
    const shallowDown = pushup.analyze(makePushup(0.31, 0.65, 0.55), 0.033);
    expect((shallowDown.repProgress ?? 0)).toBeGreaterThan(0.4);
    expect((shallowDown.repProgress ?? 0)).toBeLessThan(1);

    const shallowReturn = pushup.analyze(makePushup(0.25, 0.64, 0.48), 0.033);
    expect(shallowReturn.repIncrement).toBe(0);
    expect(shallowReturn.coachingHint).toContain('Chưa đủ sâu');
    expect(shallowReturn.coachingSpeech).toBe('Xuống sâu thêm chút');

    // Squat shallow dip (~125° knee) -> stand back up
    const squat = createSquatAnalyzer();
    const standing = makeEmptyPose(0.1);
    setPt(standing, LM.LEFT_SHOULDER, 0.5, 0.22);
    setPt(standing, LM.LEFT_HIP, 0.5, 0.5);
    setPt(standing, LM.LEFT_KNEE, 0.5, 0.72);
    setPt(standing, LM.LEFT_ANKLE, 0.5, 0.94);

    const quarterSquat = makeEmptyPose(0.1);
    setPt(quarterSquat, LM.LEFT_SHOULDER, 0.48, 0.26);
    setPt(quarterSquat, LM.LEFT_HIP, 0.38, 0.56);
    setPt(quarterSquat, LM.LEFT_KNEE, 0.55, 0.7);
    setPt(quarterSquat, LM.LEFT_ANKLE, 0.55, 0.94);

    squat.analyze(standing, 0.033);
    const dip = squat.analyze(quarterSquat, 0.033);
    expect((dip.repProgress ?? 0)).toBeGreaterThan(0.4);
    expect((dip.repProgress ?? 0)).toBeLessThan(1);
    const backUp = squat.analyze(standing, 0.033);
    expect(backUp.repIncrement).toBe(0);
    expect(backUp.coachingHint).toContain('Chưa đủ sâu');
    expect(backUp.coachingSpeech).toBe('Hạ hông sâu thêm chút');

    // Vietnamese voice number helper
    expect(numberToVietnamese(1)).toBe('Một');
    expect(numberToVietnamese(10)).toBe('Mười');
    expect(numberToVietnamese(15)).toBe('Mười lăm');
    expect(numberToVietnamese(21)).toBe('Hai mươi mốt');
  });

  it('tracks reps, holds, and L4-L5 faults cleanly without visible ankles (1–1.5m room)', () => {
    // Push-up without ankle visibility (uses knee)
    const pushup = createPushupAnalyzer();
    const makePushupNoAnkle = (bent: boolean, hipY: number) => {
      const p = makeEmptyPose(0.1);
      setPt(p, LM.LEFT_SHOULDER, 0.25, bent ? 0.62 : 0.48);
      setPt(p, LM.LEFT_ELBOW, bent ? 0.36 : 0.25, bent ? 0.58 : 0.64);
      setPt(p, LM.LEFT_WRIST, 0.25, 0.78);
      setPt(p, LM.LEFT_HIP, 0.52, hipY);
      setPt(p, LM.LEFT_KNEE, 0.78, bent ? 0.62 : 0.48);
      // ankle stays at default vis 0.1
      return p;
    };
    pushup.analyze(makePushupNoAnkle(false, 0.48), 0.033);
    pushup.analyze(makePushupNoAnkle(true, 0.62), 0.033);
    const puDone = pushup.analyze(makePushupNoAnkle(false, 0.48), 0.033);
    expect(puDone.repIncrement).toBe(1);
    expect(puDone.cleanRep).toBe(true);
    const puSag = pushup.analyze(makePushupNoAnkle(false, 0.66), 0.033);
    expect(puSag.status).toBe('danger');
    expect(puSag.issues.some((i) => i.code === 'lumbar_sag')).toBe(true);

    // Squat without ankle visibility (uses thigh angle estimate)
    const squat = createSquatAnalyzer();
    const sqUp = makeEmptyPose(0.1);
    setPt(sqUp, LM.LEFT_SHOULDER, 0.5, 0.2);
    setPt(sqUp, LM.LEFT_HIP, 0.5, 0.5);
    setPt(sqUp, LM.LEFT_KNEE, 0.5, 0.8);
    const sqDown = makeEmptyPose(0.1);
    setPt(sqDown, LM.LEFT_SHOULDER, 0.42, 0.38);
    setPt(sqDown, LM.LEFT_HIP, 0.35, 0.68);
    setPt(sqDown, LM.LEFT_KNEE, 0.6, 0.68);
    squat.analyze(sqUp, 0.033);
    const sqBottom = squat.analyze(sqDown, 0.033);
    expect(sqBottom.visibilityOk).toBe(true);
    expect(sqBottom.primaryMetric.label).toBe('Góc đùi (gần)');
    const sqDone = squat.analyze(sqUp, 0.033);
    expect(sqDone.repIncrement).toBe(1);
    expect(sqDone.cleanRep).toBe(true);

    // Split squat without ankle visibility
    const splitSquat = createSplitSquatAnalyzer();
    splitSquat.analyze(sqUp, 0.033);
    const ssDown = makeEmptyPose(0.1);
    setPt(ssDown, LM.LEFT_SHOULDER, 0.35, 0.35);
    setPt(ssDown, LM.LEFT_HIP, 0.35, 0.68);
    setPt(ssDown, LM.LEFT_KNEE, 0.6, 0.68);
    splitSquat.analyze(ssDown, 0.033);
    const ssDone = splitSquat.analyze(sqUp, 0.033);
    expect(ssDone.repIncrement).toBe(1);
    expect(ssDone.cleanRep).toBe(true);

    // Wall sit without ankle visibility
    const wallSit = createWallSitAnalyzer();
    const wsRes = wallSit.analyze(ssDown, 0.033);
    expect(wsRes.status).toBe('good');
    expect(wsRes.holdActive).toBe(true);

    // Bird-Dog without ankle visibility (uses shoulder-hip-knee)
    const birdDog = createBirdDogAnalyzer();
    const bdGood = makeEmptyPose(0.1);
    setPt(bdGood, LM.LEFT_SHOULDER, 0.25, 0.5);
    setPt(bdGood, LM.LEFT_HIP, 0.5, 0.5);
    setPt(bdGood, LM.LEFT_KNEE, 0.72, 0.5);
    const bdRes = birdDog.analyze(bdGood, 0.033);
    expect(bdRes.status).toBe('good');
    expect(bdRes.holdActive).toBe(true);
    const bdHigh = makeEmptyPose(0.1);
    setPt(bdHigh, LM.LEFT_SHOULDER, 0.25, 0.5);
    setPt(bdHigh, LM.LEFT_HIP, 0.5, 0.5);
    setPt(bdHigh, LM.LEFT_KNEE, 0.72, 0.35);
    const bdHighRes = birdDog.analyze(bdHigh, 0.033);
    expect(bdHighRes.status).toBe('danger');
    expect(bdHighRes.issues.some((i) => i.code === 'leg_too_high')).toBe(true);
  });

  it('catches diagonal 45° push-up via shoulder drop and keeps chin-up active when shoulder passes wrist', () => {
    // 1. Diagonal 45° push-up: elbow stays ~125° (above 115° threshold),
    //    but shoulder drops from y=0.45 (gap 0.35) to y=0.61 (gap 0.19, dropRatio = 45.7% >= 36%)
    const pushup = createPushupAnalyzer();
    const makeDiag = (shoulderY: number, elbowX: number, elbowY: number) => {
      const p = makeEmptyPose(0.1);
      setPt(p, LM.LEFT_SHOULDER, 0.3, shoulderY);
      setPt(p, LM.LEFT_ELBOW, elbowX, elbowY);
      setPt(p, LM.LEFT_WRIST, 0.3, 0.8);
      setPt(p, LM.LEFT_HIP, 0.55, shoulderY);
      setPt(p, LM.LEFT_ANKLE, 0.8, shoulderY);
      return p;
    };
    pushup.analyze(makeDiag(0.45, 0.3, 0.63), 0.033);
    const mid = pushup.analyze(makeDiag(0.61, 0.37, 0.7), 0.033);
    expect(mid.status).toBe('good');
    expect((mid.repProgress ?? 0)).toBeGreaterThanOrEqual(0.99);
    const top = pushup.analyze(makeDiag(0.45, 0.3, 0.63), 0.033);
    expect(top.repIncrement).toBe(1);
    expect(top.cleanRep).toBe(true);

    // 2. Chin-up where shoulder rises ABOVE wrist (s.y=0.22 < w.y=0.28, w.y < h.y=0.58)
    const chinup = createChinupAnalyzer();
    const cuBottom = makeEmptyPose(0.1);
    setPt(cuBottom, LM.LEFT_EAR, 0.5, 0.25);
    setPt(cuBottom, LM.LEFT_SHOULDER, 0.5, 0.38);
    setPt(cuBottom, LM.LEFT_ELBOW, 0.52, 0.28);
    setPt(cuBottom, LM.LEFT_WRIST, 0.5, 0.16);
    setPt(cuBottom, LM.LEFT_HIP, 0.5, 0.68);
    setPt(cuBottom, LM.LEFT_KNEE, 0.5, 0.92);

    const cuTop = makeEmptyPose(0.1);
    setPt(cuTop, LM.LEFT_EAR, 0.5, 0.1);
    setPt(cuTop, LM.LEFT_SHOULDER, 0.5, 0.22); // above wrist!
    setPt(cuTop, LM.LEFT_ELBOW, 0.62, 0.38);
    setPt(cuTop, LM.LEFT_WRIST, 0.5, 0.28); // still well above hip (0.58)
    setPt(cuTop, LM.LEFT_HIP, 0.5, 0.58);
    setPt(cuTop, LM.LEFT_KNEE, 0.5, 0.84);

    chinup.analyze(cuBottom, 0.033);
    const cuTopRes = chinup.analyze(cuTop, 0.033);
    expect(cuTopRes.status).toBe('good');
    const cuDone = chinup.analyze(cuBottom, 0.033);
    expect(cuDone.repIncrement).toBe(1);
    expect(cuDone.cleanRep).toBe(true);
  });
});
