class Sfx {
  enabled = true;

  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;

  unlock(): void {
    this.ensure();
  }

  private ensure(): AudioContext | null {
    if (!this.enabled) return null;

    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private tone(
    frequency: number,
    duration = 0.08,
    type: OscillatorType = 'sine',
    gain = 0.06,
    delay = 0,
  ): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;

    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const envelope = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.linearRampToValueAtTime(gain, start + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(envelope);
    envelope.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  pick(): void {
    this.tone(520, 0.04, 'sine', 0.03);
  }

  place(): void {
    this.tone(300, 0.06, 'triangle', 0.06);
    this.tone(460, 0.05, 'sine', 0.03, 0.03);
  }

  error(): void {
    this.tone(130, 0.12, 'sawtooth', 0.035);
  }

  clear(lines: number): void {
    const notes = [523, 659, 784, 988];
    const count = Math.min(notes.length, 1 + lines);
    for (let i = 0; i < count; i++) {
      this.tone(notes[i]!, 0.13, 'triangle', 0.05, i * 0.055);
    }
  }

  combo(level: number): void {
    this.tone(560 + level * 70, 0.1, 'square', 0.035, 0.02);
  }

  refill(): void {
    this.tone(392, 0.08, 'sine', 0.03);
    this.tone(523, 0.1, 'sine', 0.03, 0.06);
  }

  gameOver(): void {
    [392, 330, 262, 196].forEach((frequency, index) => {
      this.tone(frequency, 0.22, 'triangle', 0.05, index * 0.12);
    });
  }

  win(): void {
    [523, 659, 784, 1047].forEach((frequency, index) => {
      this.tone(frequency, 0.16, 'triangle', 0.05, index * 0.09);
    });
  }

  celebrate(): void {
    [523, 659, 784, 1047, 1319].forEach((frequency, index) => {
      this.tone(frequency, 0.18, 'triangle', 0.055, index * 0.075);
    });
  }

  button(): void {
    this.tone(660, 0.05, 'sine', 0.03);
  }
}

export const sfx = new Sfx();
