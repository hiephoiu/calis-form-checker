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

class FeedbackAudioEngine {
  private ctx: AudioContext | null = null;
  private mode: AudioMode = 'voice-beep';
  private activeIssueCode: string | null = null;
  private activeIssueStartMs = 0;
  private lastAlertMs = 0;
  private lastCoachingMs = 0;
  private lastOutOfFrameMs = 0;
  private speechUnlocked = false;
  private cachedVoices: SpeechSynthesisVoice[] = [];
  private speechTimer: number | null = null;
  private voicesListenerAttached = false;

  private readonly persistenceMs = 800;
  private readonly cooldownMs = 3500;
  private readonly coachingCooldownMs = 4000;
  private readonly outOfFrameCooldownMs = 6000;

  constructor() {
    this.attachVoicesListener();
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

  private resumeAudio(): void {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // Ignore browser autoplay rejection outside user gesture
      });
    }
  }

  /**
   * Must be called inside a user gesture handler (button click) so iOS Safari
   * unlocks both Web Audio API playback and SpeechSynthesis. Also safe to re-call
   * right after `getUserMedia` resolves in case iOS re-suspended AudioContext.
   */
  unlockAudio(): void {
    if (typeof window === 'undefined') return;
    this.attachVoicesListener();

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }

    this.resumeAudio();

    // Play a 1-sample silent buffer to genuinely unlock Web Audio on iOS WebKit
    if (this.ctx) {
      try {
        const buffer = this.ctx.createBuffer(1, 1, 22050);
        const source = this.ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(this.ctx.destination);
        source.start(0);
      } catch {
        // Ignore if context cannot start yet
      }
    }

    // Prime SpeechSynthesis with a non-empty space character (iOS ignores '')
    if (!this.speechUnlocked && 'speechSynthesis' in window) {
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

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.18,
    startOffsetSec = 0
  ): void {
    if (this.mode === 'muted' || !this.ctx) return;
    this.resumeAudio();
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime + startOffsetSec;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playRepChime(clean = true): void {
    if (clean) {
      this.playTone(587.33, 0.11, 'sine', 0.16, 0);
      this.playTone(880, 0.16, 'sine', 0.16, 0.09);
    } else {
      this.playTone(440, 0.12, 'triangle', 0.14, 0);
      this.playTone(392, 0.16, 'triangle', 0.14, 0.1);
    }
  }

  playWarningBeep(severity: 'warning' | 'danger' = 'danger'): void {
    if (severity === 'danger') {
      this.playTone(320, 0.12, 'sawtooth', 0.13, 0);
      this.playTone(240, 0.18, 'sawtooth', 0.14, 0.14);
    } else {
      this.playTone(520, 0.14, 'triangle', 0.12, 0);
    }
  }

  playTimerDone(): void {
    this.playTone(659.25, 0.14, 'sine', 0.17, 0);
    this.playTone(783.99, 0.14, 'sine', 0.17, 0.15);
    this.playTone(1046.5, 0.28, 'sine', 0.19, 0.3);
  }

  speak(text: string, interrupt = true): void {
    if (this.mode !== 'voice-beep') return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    try {
      const synth = window.speechSynthesis;
      if (this.speechTimer !== null) {
        window.clearTimeout(this.speechTimer);
        this.speechTimer = null;
      }

      const dispatch = () => {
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
      };

      // Avoid iOS WebKit bug where calling cancel() immediately before speak()
      // silently drops the new utterance.
      if (interrupt && (synth.speaking || synth.pending)) {
        synth.cancel();
        this.speechTimer = window.setTimeout(() => {
          this.speechTimer = null;
          dispatch();
        }, 70);
      } else {
        dispatch();
      }
    } catch {
      // Gracefully ignore speech synthesis errors on restricted browsers
    }
  }

  /**
   * 1-tap audio check so the user can confirm iPhone speaker / mute switch /
   * Bluetooth earbuds before stepping back from the camera.
   */
  testSound(): void {
    if (this.mode === 'muted') {
      this.mode = 'voice-beep';
    }
    this.unlockAudio();
    this.playRepChime(true);
    this.speak('Loa đã bật, sẵn sàng tập', true);
  }

  announceStart(exerciseName: string, shortSetup: string): void {
    if (this.mode === 'muted') return;
    this.playTone(523.25, 0.12, 'sine', 0.15, 0);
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
    this.playTone(783.99, 0.12, 'sine', 0.15, 0);
    if (this.mode === 'voice-beep') {
      this.speak(`${seconds} giây`, false);
    }
  }

  announceInFrame(): void {
    if (this.mode === 'muted') return;
    this.playTone(659.25, 0.1, 'sine', 0.15, 0);
    this.playTone(987.77, 0.14, 'sine', 0.15, 0.09);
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
    if (typeof window !== 'undefined') {
      if (this.speechTimer !== null) {
        window.clearTimeout(this.speechTimer);
        this.speechTimer = null;
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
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
