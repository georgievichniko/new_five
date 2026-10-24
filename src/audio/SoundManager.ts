export type SoundName = 'place' | 'win' | 'lose' | 'ui';

type AudioContextConstructor = new () => AudioContext;

const MAX_GAIN = 0.25;

export class SoundManager {
  private context: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  private enabled = true;
  private paused = false;
  private destroyed = false;

  private activeNodes = new Set<OscillatorNode>();
  private activeGains = new Set<GainNode>();

  unlock(): void {
    if (this.destroyed) return;

    try {
      if (!this.context) {
        const audioWindow = window as Window & {
          webkitAudioContext?: AudioContextConstructor;
        };

        const Context =
          window.AudioContext ?? audioWindow.webkitAudioContext;

        if (!Context) return;

        const context = new Context();
        const masterGain = context.createGain();

        masterGain.gain.value = MAX_GAIN;
        masterGain.connect(context.destination);

        this.context = context;
        this.masterGain = masterGain;
      }

      if (this.enabled && !this.paused) {
        void this.context.resume().catch(() => undefined);
      }
    } catch {
      // Web Audio API недоступен или запрещён браузером.
    }
  }

  setEnabled(on: boolean): void {
    if (this.destroyed) return;

    this.enabled = on;

    if (!on) {
      this.stopActiveSounds();
      return;
    }

    if (!this.paused && this.context?.state === 'suspended') {
      try {
        void this.context.resume().catch(() => undefined);
      } catch {
        // Восстановление звука может быть запрещено браузером.
      }
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setPaused(paused: boolean): void {
    if (this.destroyed) return;

    this.paused = paused;

    if (!this.context) return;

    try {
      if (paused) {
        this.stopActiveSounds();
        void this.context.suspend().catch(() => undefined);
      } else if (this.enabled) {
        void this.context.resume().catch(() => undefined);
      }
    } catch {
      // Контекст может быть недоступен.
    }
  }

  play(name: SoundName): void {
    if (
      this.destroyed ||
      !this.enabled ||
      this.paused ||
      !this.context ||
      !this.masterGain ||
      this.context.state !== 'running'
    ) {
      return;
    }

    try {
      switch (name) {
        case 'place':
          this.playTone(660, 0.065, 0.20, 'sine');
          break;

        case 'ui':
          this.playTone(880, 0.025, 0.045, 'sine');
          break;

        case 'win':
          this.playSequence([
            { frequency: 523.25, duration: 0.15 },
            { frequency: 659.25, duration: 0.15 },
            { frequency: 783.99, duration: 0.18 },
            { frequency: 1046.5, duration: 0.20 },
          ], 0.16);
          break;

        case 'lose':
          this.playSequence([
            { frequency: 440, duration: 0.17 },
            { frequency: 349.23, duration: 0.17 },
            { frequency: 293.66, duration: 0.20 },
          ], 0.085);
          break;
      }
    } catch {
      // Ошибки Web Audio не должны ломать игру.
    }
  }

  destroy(): void {
    if (this.destroyed) return;

    this.destroyed = true;
    this.stopActiveSounds();

    const context = this.context;

    this.context = null;
    this.masterGain = null;

    if (context) {
      try {
        void context.close().catch(() => undefined);
      } catch {
        // Контекст уже мог быть закрыт.
      }
    }
  }

  private playTone(
    frequency: number,
    duration: number,
    volume: number,
    type: OscillatorType,
  ): void {
    const context = this.context;
    const master = this.masterGain;

    if (!context || !master || context.state !== 'running') return;

    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    const start = context.currentTime;

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);

    const peak = Math.min(volume, 1);

    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(
      Math.max(peak, 0.0002),
      start + Math.min(0.008, duration / 3),
    );
    envelope.gain.exponentialRampToValueAtTime(
      0.0001,
      start + duration,
    );

    oscillator.connect(envelope);
    envelope.connect(master);

    this.track(oscillator, envelope);

    oscillator.onended = () => {
      this.untrack(oscillator, envelope);
      try {
        oscillator.disconnect();
        envelope.disconnect();
      } catch {
        // Узлы уже могли быть отключены.
      }
    };

    oscillator.start(start);
    oscillator.stop(start + duration + 0.005);
  }

  private playSequence(
    notes: ReadonlyArray<{
      frequency: number;
      duration: number;
    }>,
    volume: number,
  ): void {
    const context = this.context;
    const master = this.masterGain;

    if (!context || !master || context.state !== 'running') return;

    let offset = 0;

    for (const note of notes) {
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      const start = context.currentTime + offset;
      const duration = note.duration;

      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(note.frequency, start);

      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.exponentialRampToValueAtTime(
        Math.max(volume, 0.0002),
        start + 0.01,
      );
      envelope.gain.exponentialRampToValueAtTime(
        0.0001,
        start + duration,
      );

      oscillator.connect(envelope);
      envelope.connect(master);

      this.track(oscillator, envelope);

      oscillator.onended = () => {
        this.untrack(oscillator, envelope);
        try {
          oscillator.disconnect();
          envelope.disconnect();
        } catch {
          // Узлы уже могли быть отключены.
        }
      };

      oscillator.start(start);
      oscillator.stop(start + duration + 0.005);

      offset += duration;
    }
  }

  private track(oscillator: OscillatorNode, gain: GainNode): void {
    this.activeNodes.add(oscillator);
    this.activeGains.add(gain);
  }

  private untrack(oscillator: OscillatorNode, gain: GainNode): void {
    this.activeNodes.delete(oscillator);
    this.activeGains.delete(gain);
  }

  private stopActiveSounds(): void {
    for (const oscillator of this.activeNodes) {
      try {
        oscillator.onended = null;
        oscillator.stop();
        oscillator.disconnect();
      } catch {
        // Осциллятор уже мог завершиться.
      }
    }

    for (const gain of this.activeGains) {
      try {
        gain.disconnect();
      } catch {
        // Узел уже мог быть отключён.
      }
    }

    this.activeNodes.clear();
    this.activeGains.clear();
  }
}
