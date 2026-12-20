import type { PoseLandmark } from '../vision/geometry';

export type ExerciseMode = 'ai-camera' | 'guided-timer';

export type EquipmentType = 'bodyweight' | 'bar';

export type FormStatus = 'idle' | 'setup' | 'good' | 'warning' | 'danger';

export interface FormIssue {
  code: string;
  label: string;
  speech: string;
  severity: 'warning' | 'danger';
  /** Bone index pairs to highlight in red/amber on the skeleton overlay */
  joints?: [number, number][];
}

export interface AngleBadge {
  jointIndex: number;
  label: string;
  degrees: number;
  severity?: 'normal' | 'warning' | 'danger';
}

export interface AnalyzerFrameResult {
  status: FormStatus;
  primaryMetric: {
    label: string;
    value: string;
  };
  angles: AngleBadge[];
  issues: FormIssue[];
  /** Incremented by 1 on the frame a rep completes */
  repIncrement: number;
  /** True only when repIncrement === 1 AND no danger fault occurred during the rep */
  cleanRep: boolean;
  /** True when an isometric hold exercise is in valid position and timer should tick */
  holdActive: boolean;
  phase: string;
  visibilityOk: boolean;
  setupHint?: string;
  /** 0..1 progress from starting position (0) to valid target depth/peak (1) */
  repProgress?: number;
  /** Short on-screen coaching message (e.g. why a shallow rep was not counted) */
  coachingHint?: string;
  /** Short Vietnamese spoken coaching cue */
  coachingSpeech?: string;
}

export interface ExerciseAnalyzer {
  analyze(landmarks: PoseLandmark[], dtSec: number): AnalyzerFrameResult;
  reset(): void;
}

export interface TimerPreset {
  holdSeconds: number;
  restSeconds: number;
  cadenceHint?: string;
}

export interface ExerciseDefinition {
  id: string;
  name: string;
  englishName: string;
  category: 'push' | 'pull' | 'legs' | 'core' | 'decompression';
  equipment: EquipmentType;
  mode: ExerciseMode;
  cameraAngle: string;
  l4l5Warning: string;
  whyNoCamera?: string;
  defaultSets: number;
  defaultTarget: number;
  targetUnit: 'reps' | 'seconds';
  cues: string[];
  avoid: string[];
  timerPreset?: TimerPreset;
  createAnalyzer?: () => ExerciseAnalyzer;
}
