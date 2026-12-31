/* All sound is synthesised with WebAudio, so there are no audio assets to download. */
export type Mood = "calm" | "adventure" | "danger" | "story";

export interface Ambient { under: boolean; rain: number; speed: number; engine: boolean; island: number; mood: Mood }

export class GameAudio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private amb!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private layers: Record<string, GainNode> = {};
  private next = 0;
  private step = 0;
  private chirp = 0;
  private creak = 0;
  volume = 0.7;
  musicVolume = 0.5;

  start() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(ctx.destination);
    this.music = ctx.createGain();
    this.music.connect(this.master);
    this.amb = ctx.createBiquadFilter();
    this.amb.type = "lowpass";
    this.amb.frequency.value = 16000;
    this.amb.connect(this.master);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      last = last * 0.6 + (Math.random() * 2 - 1) * 0.4;
      d[i] = last;
    }
    const layer = (name: string, type: BiquadFilterType, freq: number, lfo: number, depth: number) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = 0;
      const out = ctx.createGain();
      src.connect(filter).connect(g).connect(out).connect(this.amb);
      if (lfo) {
        const o = ctx.createOscillator();
        o.frequency.value = lfo;
        const a = ctx.createGain();
        a.gain.value = depth;
        out.gain.value = 1 - depth;
        o.connect(a).connect(out.gain);
        o.start();
      }
      src.start(0, Math.random() * 2);
      this.layers[name] = g;
    };
    layer("waves", "lowpass", 520, 0.13, 0.55);
    layer("surf", "bandpass", 1400, 0.21, 0.8);
    layer("wind", "bandpass", 380, 0.07, 0.6);
    layer("rain", "highpass", 2400, 0, 0);
    layer("deep", "lowpass", 160, 0.3, 0.4);
    const engine = ctx.createOscillator();
    engine.type = "sawtooth";
    engine.frequency.value = 46;
    const ef = ctx.createBiquadFilter();
    ef.frequency.value = 220;
    const eg = ctx.createGain();
    eg.gain.value = 0;
    engine.connect(ef).connect(eg).connect(this.amb);
    engine.start();
    this.layers.engine = eg;
  }

  private tone(freq: number, dur: number, vol: number, type: OscillatorType = "sine", out: AudioNode = this.master, slide = 0, delay = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private burst(freq: number, dur: number, vol: number, out: AudioNode, type: BiquadFilterType = "bandpass", delay = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 2);
    src.stop(t + dur + 0.05);
  }

  /** Play an effect. rel = source position relative to the listener (x right, z forward). */
  play(name: string, rel?: { x: number; y: number; z: number }) {
    if (!this.ctx) return;
    let out: AudioNode = this.amb;
    if (rel && Math.hypot(rel.x, rel.z) > 1) {
      const p = this.ctx.createPanner();
      p.panningModel = "equalpower";
      p.refDistance = 3;
      p.rolloffFactor = 0.8;
      p.positionX.value = rel.x;
      p.positionY.value = rel.y;
      p.positionZ.value = -rel.z;
      p.connect(this.amb);
      out = p;
    }
    if (name === "splash") { this.burst(900, 0.5, 0.7, out); this.burst(2500, 0.25, 0.3, out, "highpass", 0.05); }
    else if (name === "throw" || name === "swing") this.burst(1600, 0.18, 0.35, out);
    else if (name === "pickup") { this.tone(520, 0.12, 0.16, "triangle", out); this.tone(780, 0.16, 0.14, "triangle", out, 0, 0.07); }
    else if (name === "place" || name === "chop") { this.burst(320, 0.14, 1.1, out, "lowpass"); this.tone(150, 0.16, 0.25, "square", out, -60); if (name === "chop") this.burst(1800, 0.08, 0.4, out, "bandpass", 0.1); }
    else if (name === "craft") [0, 0.12, 0.24].forEach((d) => this.burst(700, 0.09, 0.8, out, "bandpass", d));
    else if (name === "break") { this.burst(500, 0.4, 1, out, "lowpass"); this.tone(110, 0.3, 0.2, "sawtooth", out, -50); }
    else if (name === "bite") { this.tone(90, 0.25, 0.45, "sawtooth", out, -40); this.burst(700, 0.3, 0.8, out); }
    else if (name === "hit") this.burst(420, 0.16, 1.2, out, "lowpass");
    else if (name === "hurt") this.tone(220, 0.3, 0.3, "sawtooth", out, -120);
    else if (name === "eat") [0, 0.13, 0.27].forEach((d) => this.burst(1100, 0.07, 0.6, out, "bandpass", d));
    else if (name === "drink") [0, 0.14, 0.28].forEach((d, i) => this.tone(320 + i * 40, 0.1, 0.2, "sine", out, 140, d));
    else if (name === "sizzle") this.burst(5200, 1.3, 0.3, out, "highpass");
    else if (name === "bubble") [0, 0.09, 0.16].forEach((d, i) => this.tone(400 + i * 90, 0.12, 0.18, "sine", out, 300, d));
    else if (name === "engine") this.tone(60, 0.8, 0.3, "sawtooth", out, 40);
    else if (name === "danger") [0, 0.3].forEach((d) => this.tone(98, 0.5, 0.35, "sawtooth", out, 30, d));
    else if (name === "quest" || name === "arrive") [0, 2, 4, 7].forEach((n, i) => this.tone(392 * 2 ** (n / 12), 0.9, 0.14, "triangle", this.master, 0, i * 0.13));
  }

  update(a: Ambient, dt: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.master.gain.value = this.volume;
    const set = (k: string, v: number) => this.layers[k]?.gain.setTargetAtTime(v, ctx.currentTime, 0.4);
    set("waves", a.under ? 0.1 : 0.55);
    set("surf", a.under ? 0 : 0.08 + Math.min(0.2, a.speed * 0.03));
    set("wind", a.under ? 0 : 0.12 + a.rain * 0.4 + a.speed * 0.012);
    set("rain", a.under ? 0 : a.rain * 0.35);
    set("deep", a.under ? 0.9 : 0);
    set("engine", a.engine ? 0.14 : 0);
    this.amb.frequency.setTargetAtTime(a.under ? 700 : 16000, ctx.currentTime, 0.15);
    this.music.gain.setTargetAtTime(this.musicVolume * (a.under ? 0.5 : 1), ctx.currentTime, 0.3);

    this.chirp -= dt;
    if (this.chirp <= 0) {
      this.chirp = 2 + Math.random() * (a.island ? 3 : 14);
      if (!a.under && !a.rain) {
        const base = 2200 + Math.random() * 1400;
        for (let i = 0; i < 3; i++) this.tone(base, 0.09, a.island ? 0.05 : 0.025, "sine", this.amb, 700 - i * 300, i * 0.11);
      }
    }
    this.creak -= dt;
    if (this.creak <= 0) {
      this.creak = 4 + Math.random() * 7;
      if (!a.under) this.tone(130 + Math.random() * 60, 0.35, 0.04, "sawtooth", this.amb, -40);
    }
    // generative pentatonic music
    if (ctx.currentTime >= this.next) {
      const beat = { calm: 0.85, adventure: 0.42, danger: 0.24, story: 0.65 }[a.mood];
      this.next = ctx.currentTime + beat;
      const scale = a.mood === "danger" ? [0, 1, 5, 7, 8] : a.mood === "story" ? [0, 3, 5, 7, 10] : [0, 2, 4, 7, 9];
      const root = a.mood === "danger" ? 146.8 : 220;
      const s = this.step++;
      const n = (i: number) => root * 2 ** ((scale[i % 5] + 12 * Math.floor(i / 5)) / 12);
      if (a.mood === "danger") {
        this.tone(n(0) / 2, 0.22, 0.2, "triangle", this.music);
        if (s % 2) this.tone(n((s * 3) % 7), 0.18, 0.07, "square", this.music);
      } else {
        if (s % 8 === 0) this.tone(n([0, 3, 2, 4][(s / 8) % 4]) / 2, beat * 7, 0.07, "sine", this.music);
        if (a.mood === "adventure" || Math.random() < 0.55) {
          const note = n((s * (a.mood === "story" ? 2 : 3) + (s % 5)) % 10);
          this.tone(note, 1.4, 0.055, "sine", this.music);
          this.tone(note * 2.76, 0.5, 0.012, "sine", this.music); // metallophone overtone
        }
      }
    }
  }

  stop() {
    this.ctx?.close();
    this.ctx = null;
  }
}
