import type { FormIssue } from '../exercises/types';

export type AudioMode = 'voice-beep' | 'beep-only' | 'muted';

class FeedbackAudioEngine {
  private ctx: AudioContext | null = null;
  private mode: AudioMode = 'voice-beep';
  private activeIssueCode: string | null = null;
  private activeIssueStartMs = 0;
  private lastAlertMs = 0;

  private readonly persistenceMs = 800;
  private readonly cooldownMs = 3500;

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
   * Must be called inside a user gesture handler (button click) so iOS Safari
   * unlocks Web Audio API playback.
   */
  unlockAudio(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // Ignore browser autoplay rejection outside user gesture
      });
    }
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.16,
    startOffsetSec = 0
  ): void {
    if (this.mode === 'muted') return;
    if (!this.ctx || this.ctx.state !== 'running') return;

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
      this.playTone(587.33, 0.11, 'sine', 0.14, 0);
      this.playTone(880, 0.16, 'sine', 0.14, 0.09);
    } else {
      this.playTone(440, 0.12, 'triangle', 0.12, 0);
      this.playTone(392, 0.16, 'triangle', 0.12, 0.1);
    }
  }

  playWarningBeep(severity: 'warning' | 'danger' = 'danger'): void {
    if (severity === 'danger') {
      this.playTone(320, 0.12, 'sawtooth', 0.11, 0);
      this.playTone(240, 0.18, 'sawtooth', 0.12, 0.14);
    } else {
      this.playTone(520, 0.14, 'triangle', 0.11, 0);
    }
  }

  playTimerDone(): void {
    this.playTone(659.25, 0.14, 'sine', 0.16, 0);
    this.playTone(783.99, 0.14, 'sine', 0.16, 0.15);
    this.playTone(1046.5, 0.28, 'sine', 0.18, 0.3);
  }

  speak(text: string): void {
    if (this.mode !== 'voice-beep') return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'vi-VN';
      utter.rate = 1.05;
      utter.pitch = 1.0;

      const voices = synth.getVoices();
      const viVoice = voices.find((v) => v.lang.toLowerCase().startsWith('vi'));
      if (viVoice) {
        utter.voice = viVoice;
      }
      synth.speak(utter);
    } catch {
      // Gracefully ignore speech synthesis errors on restricted browsers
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
  processIssues(issues: FormIssue[], nowMs = performance.now()): void {
    if (this.mode === 'muted' || issues.length === 0) {
      this.activeIssueCode = null;
      this.activeIssueStartMs = 0;
      return;
    }

    // Prioritize danger issues over warnings
    const primary = issues.find((i) => i.severity === 'danger') ?? issues[0];

    if (this.activeIssueCode !== primary.code) {
      this.activeIssueCode = primary.code;
      this.activeIssueStartMs = nowMs;
      return;
    }

    const persistedMs = nowMs - this.activeIssueStartMs;
    const sinceLastAlert = nowMs - this.lastAlertMs;

    if (persistedMs >= this.persistenceMs && sinceLastAlert >= this.cooldownMs) {
      this.lastAlertMs = nowMs;
      this.playWarningBeep(primary.severity);
      if (this.mode === 'voice-beep') {
        this.speak(primary.speech);
      }
    }
  }

  resetTracking(): void {
    this.activeIssueCode = null;
    this.activeIssueStartMs = 0;
  }
}

export const feedbackAudio = new FeedbackAudioEngine();
