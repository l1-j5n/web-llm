/**
 * Tiny WebAudio blips so the prototype has feedback without shipping audio
 * files. Everything is synthesised on the fly.
 */
export class Sfx {
  private ctx: AudioContext | null = null;

  private ensure(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    gain: number,
    delay = 0
  ): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  snap(): void {
    this.tone(660, 0.07, "triangle", 0.09);
    this.tone(990, 0.09, "triangle", 0.05, 0.045);
  }

  wrong(): void {
    this.tone(150, 0.16, "sawtooth", 0.045);
  }

  win(): void {
    [523, 659, 784, 1046].forEach((f, i) =>
      this.tone(f, 0.22, "triangle", 0.08, i * 0.11)
    );
  }
}
