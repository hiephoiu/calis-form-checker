import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';

const CDN_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const CDN_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

let landmarkerPromise: Promise<PoseLandmarker> | null = null;
let lastTimestampMs = -1;

function resolveLocalAssetUrl(relPath: string): string {
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const cleanRel = relPath.replace(/^\/+/, '');
  return new URL(`${normalizedBase}${cleanRel}`, window.location.href).href;
}

async function createWithDelegate(
  wasmUrl: string,
  modelUrl: string,
  delegate: 'GPU' | 'CPU'
): Promise<PoseLandmarker> {
  const vision = await FilesetResolver.forVisionTasks(wasmUrl);
  return PoseLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: modelUrl,
      delegate,
    },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

async function initLandmarker(): Promise<PoseLandmarker> {
  const localWasm = resolveLocalAssetUrl('mediapipe/wasm');
  const localModel = resolveLocalAssetUrl('mediapipe/models/pose_landmarker_lite.task');

  const attempts: Array<{ label: string; wasm: string; model: string; delegate: 'GPU' | 'CPU' }> = [
    { label: 'local/GPU', wasm: localWasm, model: localModel, delegate: 'GPU' },
    { label: 'local/CPU', wasm: localWasm, model: localModel, delegate: 'CPU' },
    { label: 'cdn/GPU', wasm: CDN_WASM_URL, model: CDN_MODEL_URL, delegate: 'GPU' },
    { label: 'cdn/CPU', wasm: CDN_WASM_URL, model: CDN_MODEL_URL, delegate: 'CPU' },
  ];

  let lastErr: unknown;
  for (const a of attempts) {
    try {
      const lm = await createWithDelegate(a.wasm, a.model, a.delegate);
      return lm;
    } catch (err) {
      lastErr = err;
      console.warn(`MediaPipe Pose init failed (${a.label}):`, err);
    }
  }
  throw lastErr ?? new Error('Không khởi tạo được MediaPipe PoseLandmarker.');
}

export async function getPoseLandmarker(): Promise<PoseLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = initLandmarker().catch((err) => {
      landmarkerPromise = null;
      throw err;
    });
  }
  return landmarkerPromise;
}

/**
 * Ensures strictly monotonic timestamps for MediaPipe VIDEO mode so seeking or
 * paused duplicate frames never throw runtime exceptions.
 */
export function nextTimestampMs(rawMs: number): number {
  const rounded = Math.max(0, Math.round(rawMs));
  if (rounded <= lastTimestampMs) {
    lastTimestampMs += 1;
  } else {
    lastTimestampMs = rounded;
  }
  return lastTimestampMs;
}
