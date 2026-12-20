import type { FormIssue } from '../exercises/types';

export type AudioMode = 'voice-beep' | 'beep-only' | 'muted';

const ONES = ['', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

export function numberToVietnamese(n: number): string {
  const num = Math.floor(Math.max(0, n));
  if (num === 0) return 'Không';
  if (num < 10) return capitalize(ONES[num]);
  if (num === 10) return 'Mười';
  if (num < 20) {
    const unit = num % 10;
    if (unit === 5) return 'Mười lăm';
    return `Mười ${ONES[unit]}`;
  }
  if (num < 100) {
    const tens = Math.floor(num / 10);
    const unit = num % 10;
    const prefix = `${capitalize(ONES[tens])} mươi`;
    if (unit === 0) return prefix;
    if (unit === 1) return `${prefix} mốt`;
    if (unit === 4) return `${prefix} tư`;
    if (unit === 5) return `${prefix} lăm`;
    return `${prefix} ${ONES[unit]}`;
  }
  return String(num);
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

interface WavNote {
  freq: number;
  durationSec: number;
  startSec: number;
  gain?: number;
  wave?: 'sine' | 'triangle' | 'sawtooth';
}

type SoundKey =
  | 'silent'
  | 'repClean'
  | 'repFaulty'
  | 'danger'
  | 'warning'
  | 'ready'
  | 'timerDone';

/**
 * Generates an in-memory 16-bit mono PCM WAV Blob URL so chimes play via
 * `HTMLAudioElement` (`navigator.audioSession.type = 'playback'`), which works
 * reliably on iOS Safari even when `AudioContext` is suspended or muted by the
 * hardware silent switch.
 */
function createWavBlobUrl(notes: WavNote[], sampleRate = 22050): string | null {
  if (typeof URL === 'undefined' || typeof Blob === 'undefined') return null;

  const totalSec = notes.reduce(
    (max, n) => Math.max(max, n.startSec + n.durationSec),
    0.05
  );
  const numSamples = Math.max(1, Math.ceil(totalSec * sampleRate));
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  // RIFF/WAVE header
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const samples = new Float32Array(numSamples);
  const fadeSamples = Math.floor(0.01 * sampleRate);

  for (const note of notes) {
    if (note.freq <= 0) continue;
    const startIdx = Math.floor(note.startSec * sampleRate);
    const lenSamples = Math.floor(note.durationSec * sampleRate);
    const peak = note.gain ?? 0.3;
    const wave = note.wave ?? 'sine';

    for (let i = 0; i < lenSamples; i++) {
      const idx = startIdx + i;
      if (idx >= numSamples) break;

      const t = i / sampleRate;
      const phase = 2 * Math.PI * note.freq * t;
      let raw = 0;
      if (wave === 'sine') {
        raw = Math.sin(phase);
      } else if (wave === 'triangle') {
        raw = (2 / Math.PI) * Math.asin(Math.sin(phase));
      } else {
        // Softened sawtooth
        const frac = (note.freq * t) % 1;
        raw = 2 * frac - 1;
      }

      let env = 1;
      if (i < fadeSamples) {
        env = i / Math.max(1, fadeSamples);
      } else if (i > lenSamples - fadeSamples) {
        env = (lenSamples - i) / Math.max(1, fadeSamples);
      }
      samples[idx] += raw * peak * Math.max(0, env);
    }
  }

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

class FeedbackAudioEngine {
  private player: HTMLAudioElement | null = null;
  private sounds: Partial<Record<SoundKey, string>> = {};
  private soundsInitialized = false;
  private mode: AudioMode = 'voice-beep';
  private activeIssueCode: string | null = null;
  private activeIssueStartMs = 0;
  private lastAlertMs = 0;
  private lastCoachingMs = 0;
  private lastOutOfFrameMs = 0;
  private speechUnlocked = false;
  private cachedVoices: SpeechSynthesisVoice[] = [];
  private voicesListenerAttached = false;

  private readonly persistenceMs = 800;
  private readonly cooldownMs = 3500;
  private readonly coachingCooldownMs = 4000;
  private readonly outOfFrameCooldownMs = 6000;

  constructor() {
    this.attachVoicesListener();
  }

  private setPlaybackAudioSession(): void {
    if (typeof navigator === 'undefined') return;
    try {
      const nav = navigator as unknown as { audioSession?: { type: string } };
      if (nav.audioSession && nav.audioSession.type !== 'playback') {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Ignore unsupported audioSession API
    }
  }

  private ensureSounds(): void {
    if (this.soundsInitialized || typeof window === 'undefined') return;
    this.soundsInitialized = true;

    const specs: Record<SoundKey, WavNote[]> = {
      silent: [{ freq: 0, startSec: 0, durationSec: 0.05, gain: 0 }],
      repClean: [
        { freq: 587.33, startSec: 0, durationSec: 0.11, gain: 0.35, wave: 'sine' },
        { freq: 880, startSec: 0.09, durationSec: 0.18, gain: 0.38, wave: 'sine' },
      ],
      repFaulty: [
        { freq: 440, startSec: 0, durationSec: 0.12, gain: 0.32, wave: 'triangle' },
        { freq: 370, startSec: 0.11, durationSec: 0.18, gain: 0.34, wave: 'triangle' },
      ],
      danger: [
        { freq: 310, startSec: 0, durationSec: 0.13, gain: 0.45, wave: 'sawtooth' },
        { freq: 230, startSec: 0.15, durationSec: 0.2, gain: 0.45, wave: 'sawtooth' },
      ],
      warning: [
        { freq: 520, startSec: 0, durationSec: 0.18, gain: 0.35, wave: 'triangle' },
      ],
      ready: [
        { freq: 659.25, startSec: 0, durationSec: 0.1, gain: 0.32, wave: 'sine' },
        { freq: 987.77, startSec: 0.09, durationSec: 0.16, gain: 0.36, wave: 'sine' },
      ],
      timerDone: [
        { freq: 659.25, startSec: 0, durationSec: 0.13, gain: 0.35, wave: 'sine' },
        { freq: 783.99, startSec: 0.13, durationSec: 0.13, gain: 0.38, wave: 'sine' },
        { freq: 1046.5, startSec: 0.26, durationSec: 0.3, gain: 0.42, wave: 'sine' },
      ],
    };

    for (const key of Object.keys(specs) as SoundKey[]) {
      const url = createWavBlobUrl(specs[key]);
      if (url) {
        this.sounds[key] = url;
      }
    }

    if (typeof Audio !== 'undefined') {
      const el = new Audio();
      el.preload = 'auto';
      (el as unknown as { playsInline?: boolean }).playsInline = true;
      this.player = el;
    }
  }

  private attachVoicesListener(): void {
    if (
      this.voicesListenerAttached ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      return;
    }
    this.voicesListenerAttached = true;
    const refreshVoices = () => {
      try {
        this.cachedVoices = window.speechSynthesis.getVoices();
      } catch {
        // Ignore on restricted environments
      }
    };
    refreshVoices();
    try {
      window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
    } catch {
      // Fallback for older WebKit
    }
  }

  setMode(mode: AudioMode): void {
    this.mode = mode;
    if (mode === 'muted') {
      this.stopSpeech();
    }
  }

  getMode(): AudioMode {
    return this.mode;
  }

  /**
   * Plays a WAV cue through the single reusable HTMLAudioElement.
   */
  private playSound(key: SoundKey, force = false): void {
    if (!force && this.mode === 'muted') return;
    if (typeof window === 'undefined') return;
    this.setPlaybackAudioSession();
    this.ensureSounds();

    const url = this.sounds[key];
    const el = this.player;
    if (!url || !el) return;

    try {
      el.pause();
      el.src = url;
      el.currentTime = 0;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Ignore autoplay rejection outside user gesture
        });
      }
    } catch {
      // Ignore media playback errors
    }
  }

  /**
   * Must be called inside a user gesture handler (button tap) so iOS Safari
   * unlocks HTMLAudioElement playback (and optionally SpeechSynthesis).
   */
  unlockAudio(primeSpeech = false): void {
    if (typeof window === 'undefined') return;
    this.attachVoicesListener();
    this.setPlaybackAudioSession();
    this.ensureSounds();

    // Unlock persistent HTMLAudioElement with silent WAV only if not playing a real sound
    if (this.player && this.player.paused) {
      this.playSound('silent', true);
    }

    if (primeSpeech && !this.speechUnlocked && 'speechSynthesis' in window) {
      try {
        const primer = new SpeechSynthesisUtterance(' ');
        primer.volume = 0.01;
        primer.rate = 2;
        primer.lang = 'vi-VN';
        window.speechSynthesis.speak(primer);
        window.speechSynthesis.resume?.();
        this.speechUnlocked = true;
      } catch {
        // Ignore on restricted browsers
      }
    }
  }

  playRepChime(clean = true): void {
    this.playSound(clean ? 'repClean' : 'repFaulty');
  }

  playWarningBeep(severity: 'warning' | 'danger' = 'danger'): void {
    this.playSound(severity === 'danger' ? 'danger' : 'warning');
  }

  playTimerDone(): void {
    this.playSound('timerDone');
  }

  /**
   * Always invokes `synth.speak()` synchronously (no setTimeout) so iOS Safari
   * preserves the user-gesture chain.
   */
  speak(text: string, interrupt = true): void {
    if (this.mode !== 'voice-beep') return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    try {
      const synth = window.speechSynthesis;
      if (interrupt && (synth.speaking || synth.pending)) {
        synth.cancel();
      }
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'vi-VN';
      utter.rate = 1.05;
      utter.pitch = 1.0;

      const voices =
        this.cachedVoices.length > 0 ? this.cachedVoices : synth.getVoices();
      const viVoice = voices.find((v) => v.lang.toLowerCase().startsWith('vi'));
      if (viVoice) {
        utter.voice = viVoice;
      }
      synth.resume?.();
      synth.speak(utter);
      this.speechUnlocked = true;
    } catch {
      // Gracefully ignore speech synthesis errors on restricted browsers
    }
  }

  /**
   * 1-tap audio check: plays WAV chime and speaks synchronously inside the click
   * gesture (with NO silent speech primer to collide with it), returning a short
   * diagnostic summary.
   */
  testSound(): string {
    if (this.mode === 'muted') {
      this.mode = 'voice-beep';
    }
    this.attachVoicesListener();
    this.setPlaybackAudioSession();
    this.ensureSounds();

    this.playSound('repClean', true);
    this.speak('Loa đã bật, sẵn sàng tập', true);

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return 'WAV đã phát • Trình duyệt không hỗ trợ TTS';
    }
    const voices =
      this.cachedVoices.length > 0
        ? this.cachedVoices
        : window.speechSynthesis.getVoices();
    const viVoice = voices.find((v) => v.lang.toLowerCase().startsWith('vi'));
    return `WAV đã phát • TTS: ${voices.length} giọng (${viVoice ? viVoice.name : 'mặc định vi-VN'})`;
  }

  announceStart(exerciseName: string, shortSetup: string): void {
    if (this.mode === 'muted') return;
    this.playSound('ready');
    if (this.mode === 'voice-beep') {
      this.speak(`Bắt đầu ${exerciseName}. ${shortSetup}`, true);
    }
  }

  announceRep(repNumber: number, clean: boolean): void {
    this.playRepChime(clean);
    if (this.mode === 'voice-beep') {
      const word = numberToVietnamese(repNumber);
      this.speak(clean ? word : `${word}, chú ý lưng`, true);
    }
  }

  announceHoldMilestone(seconds: number): void {
    this.playSound('ready');
    if (this.mode === 'voice-beep') {
      this.speak(`${seconds} giây`, false);
    }
  }

  announceInFrame(): void {
    if (this.mode === 'muted') return;
    this.playSound('ready');
    if (this.mode === 'voice-beep') {
      this.speak('Đã thấy người, bắt đầu tập', true);
    }
  }

  announceOutOfFrame(nowMs = performance.now()): void {
    if (this.mode === 'muted') return;
    if (nowMs - this.lastOutOfFrameMs < this.outOfFrameCooldownMs) return;
    this.lastOutOfFrameMs = nowMs;
    this.playWarningBeep('warning');
    if (this.mode === 'voice-beep') {
      this.speak('Lùi lại một chút để thấy vai và hông', true);
    }
  }

  stopSpeech(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  /**
   * Called once per frame with current active issues.
   * Only fires beep/voice after the same issue persists >= 800ms,
   * and enforces a 3.5s cooldown between alerts.
   */
  processIssues(issues: FormIssue[], nowMs = performance.now()): boolean {
    if (this.mode === 'muted' || issues.length === 0) {
      this.activeIssueCode = null;
      this.activeIssueStartMs = 0;
      return false;
    }

    const primary = issues.find((i) => i.severity === 'danger') ?? issues[0];

    if (this.activeIssueCode !== primary.code) {
      this.activeIssueCode = primary.code;
      this.activeIssueStartMs = nowMs;
      return false;
    }

    const persistedMs = nowMs - this.activeIssueStartMs;
    const sinceLastAlert = nowMs - this.lastAlertMs;

    if (persistedMs >= this.persistenceMs && sinceLastAlert >= this.cooldownMs) {
      this.lastAlertMs = nowMs;
      this.playWarningBeep(primary.severity);
      if (this.mode === 'voice-beep') {
        this.speak(primary.speech, true);
      }
      return true;
    }
    return false;
  }

  /**
   * Speaks shallow-rep or posture coaching cues with a 4s cooldown.
   * Never interrupts active danger alerts.
   */
  processCoaching(speech: string | undefined, nowMs = performance.now()): void {
    if (!speech || this.mode !== 'voice-beep') return;
    if (this.activeIssueCode !== null) return;
    if (nowMs - this.lastCoachingMs < this.coachingCooldownMs) return;
    if (nowMs - this.lastAlertMs < 1500) return;

    this.lastCoachingMs = nowMs;
    this.speak(speech, false);
  }

  resetTracking(): void {
    this.activeIssueCode = null;
    this.activeIssueStartMs = 0;
    this.lastCoachingMs = 0;
    this.lastOutOfFrameMs = 0;
  }
}

export const feedbackAudio = new FeedbackAudioEngine();
