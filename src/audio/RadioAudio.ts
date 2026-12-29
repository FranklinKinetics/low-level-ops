export class RadioAudio {
  private ctx: AudioContext | null = null;
  private muted = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopSpeech();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Headless or restricted audio contexts fail silently
    }
  }

  public playStaticBurst(durationSec = 0.22): void {
    if (this.muted || typeof window === 'undefined') return;
    try {
      this.unlock();
      const ctx = this.ctx;
      if (!ctx) return;

      const sampleCount = Math.floor(ctx.sampleRate * durationSec);
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.35;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.value = 1450;
      bandpass.Q.value = 2.6;

      const highshelf = ctx.createBiquadFilter();
      highshelf.type = 'highpass';
      highshelf.frequency.value = 420;

      const gain = ctx.createGain();
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.06, now + durationSec * 0.7);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

      source.connect(bandpass);
      bandpass.connect(highshelf);
      highshelf.connect(gain);
      gain.connect(ctx.destination);

      source.start(now);
      source.stop(now + durationSec + 0.02);
    } catch {
      // Ignore audio errors
    }
  }

  public playRadioCall(text: string, isFactor: boolean): void {
    if (this.muted || typeof window === 'undefined') return;
    this.playStaticBurst(0.24);

    if (typeof window.speechSynthesis === 'undefined') return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = isFactor ? 1.18 : 1.08;
      utter.pitch = isFactor ? 1.0 : 0.88;
      utter.volume = 0.85;
      utter.onend = () => {
        if (!this.muted) this.playStaticBurst(0.14);
      };
      setTimeout(() => {
        if (!this.muted) {
          window.speechSynthesis.speak(utter);
        }
      }, 170);
    } catch {
      // Ignore speech synthesis errors
    }
  }

  public playAlertTone(kind: 'gate' | 'caution' | 'critical' | 'hazard' | 'triage'): void {
    if (this.muted || typeof window === 'undefined') return;
    try {
      this.unlock();
      const ctx = this.ctx;
      if (!ctx) return;

      const now = ctx.currentTime;
      const playBeep = (freq: number, startOffset: number, dur: number, vol: number, type: OscillatorType = 'triangle') => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.001, now + startOffset);
        gain.gain.linearRampToValueAtTime(vol, now + startOffset + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + dur + 0.02);
      };

      if (kind === 'gate') {
        playBeep(880, 0, 0.08, 0.07, 'sine');
      } else if (kind === 'triage') {
        playBeep(740, 0, 0.07, 0.08, 'sine');
        playBeep(1108, 0.09, 0.11, 0.08, 'sine');
      } else if (kind === 'caution') {
        playBeep(520, 0, 0.12, 0.09, 'triangle');
        playBeep(520, 0.16, 0.12, 0.09, 'triangle');
      } else if (kind === 'hazard') {
        playBeep(960, 0, 0.09, 0.11, 'square');
        playBeep(720, 0.11, 0.09, 0.11, 'square');
        playBeep(960, 0.22, 0.11, 0.11, 'square');
      } else {
        // critical / GPWS
        playBeep(440, 0, 0.18, 0.12, 'sawtooth');
        playBeep(330, 0.2, 0.22, 0.12, 'sawtooth');
      }
    } catch {
      // Ignore audio errors
    }
  }

  public stopSpeech(): void {
    if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
}
