// A small lofi generator built on the Web Audio API: warm chords, a soft beat and
// vinyl crackle, made live in the browser. No audio file is downloaded or uploaded.

export type LofiMood = 'calm' | 'rain' | 'night';

const MOODS: Record<LofiMood, { bpm: number; chords: number[][]; rain: number }> = {
  // MIDI notes for a 4-chord loop (two bars each)
  calm: { bpm: 74, chords: [[57, 60, 64, 67], [53, 57, 60, 64], [50, 53, 57, 60], [55, 59, 62, 65]], rain: 0 },
  rain: { bpm: 68, chords: [[52, 55, 59, 62], [48, 52, 55, 59], [45, 48, 52, 55], [47, 50, 54, 57]], rain: 0.05 },
  night: { bpm: 62, chords: [[50, 53, 57, 60], [55, 58, 62, 65], [48, 51, 55, 58], [53, 57, 60, 64]], rain: 0.02 },
};

const freq = (note: number) => 440 * 2 ** ((note - 69) / 12);

export class LofiPlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private noise: AudioBuffer | null = null;
  private bed: AudioBufferSourceNode | null = null;
  private bedGain: GainNode | null = null;
  private timer: number | null = null;
  private step = 0;
  private nextTime = 0;
  private volume = 0.5;
  mood: LofiMood = 'calm';

  get playing() { return this.timer !== null; }

  static supported() {
    return typeof window !== 'undefined' && ('AudioContext' in window || 'webkitAudioContext' in window);
  }

  async start() {
    if (this.playing) return;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 2200;
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      this.filter.connect(this.master).connect(this.ctx.destination);
      this.noise = this.makeNoise();
    }
    await this.ctx.resume();
    this.master!.gain.setTargetAtTime(this.volume * 0.6, this.ctx.currentTime, 0.4);
    this.startBed();
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 50);
  }

  stop() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    const bed = this.bed;
    this.bed = null;
    if (bed) window.setTimeout(() => { try { bed.stop(); } catch { /* already stopped */ } }, 600);
    if (this.ctx) window.setTimeout(() => { if (!this.playing) void this.ctx?.suspend(); }, 700);
  }

  setVolume(value: number) {
    this.volume = Math.min(1, Math.max(0, value));
    if (this.ctx && this.master && this.playing) this.master.gain.setTargetAtTime(this.volume * 0.6, this.ctx.currentTime, 0.1);
  }

  setMood(mood: LofiMood) {
    this.mood = mood;
    if (this.playing) { this.stopBed(); this.startBed(); }
  }

  private makeNoise() {
    const ctx = this.ctx!;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  // Vinyl crackle and optional rain: looped, quiet, filtered noise
  private startBed() {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = MOODS[this.mood].rain ? 1200 : 3500;
    this.bedGain = ctx.createGain();
    this.bedGain.gain.value = 0.012 + MOODS[this.mood].rain;
    source.connect(band).connect(this.bedGain).connect(this.master!);
    source.start();
    this.bed = source;
  }

  private stopBed() {
    try { this.bed?.stop(); } catch { /* already stopped */ }
    this.bed = null;
  }

  private schedule() {
    const ctx = this.ctx!;
    const sixteenth = 60 / MOODS[this.mood].bpm / 4;
    while (this.nextTime < ctx.currentTime + 0.2) {
      this.playStep(this.step, this.nextTime, sixteenth);
      // Swing: every second sixteenth comes a little late
      this.nextTime += sixteenth * (this.step % 2 === 0 ? 1.12 : 0.88);
      this.step = (this.step + 1) % 128;
    }
  }

  private playStep(step: number, time: number, sixteenth: number) {
    const { chords } = MOODS[this.mood];
    const inBar = step % 16;
    if (step % 32 === 0) {
      const chord = chords[Math.floor(step / 32) % chords.length];
      chord.forEach((note, i) => this.keys(freq(note), time + i * 0.02, sixteenth * 30));
      this.keys(freq(chord[0] - 12), time, sixteenth * 30, 0.09);
    }
    if (inBar === 0 || inBar === 10) this.kick(time);
    if (inBar === 4 || inBar === 12) this.snare(time);
    if (step % 2 === 0) this.hat(time, inBar % 4 === 2 ? 0.05 : 0.025);
    if (inBar === 14 && Math.random() < 0.5) {
      const chord = chords[Math.floor(step / 32) % chords.length];
      this.keys(freq(chord[Math.floor(Math.random() * chord.length)] + 12), time, sixteenth * 6, 0.04);
    }
  }

  private keys(hz: number, time: number, length: number, level = 0.06) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = hz;
    osc.detune.value = Math.random() * 8 - 4;
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
    osc.connect(gain).connect(this.filter!);
    osc.start(time);
    osc.stop(time + length + 0.05);
  }

  private kick(time: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(120, time);
    osc.frequency.exponentialRampToValueAtTime(45, time + 0.15);
    gain.gain.setValueAtTime(0.35, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.3);
    osc.connect(gain).connect(this.filter!);
    osc.start(time);
    osc.stop(time + 0.32);
  }

  private snare(time: number) { this.noiseHit(time, 1800, 0.12, 0.18); }
  private hat(time: number, level: number) { this.noiseHit(time, 7000, 0.04, level); }

  private noiseHit(time: number, hz: number, length: number, level: number) {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const band = ctx.createBiquadFilter();
    band.type = hz > 5000 ? 'highpass' : 'bandpass';
    band.frequency.value = hz;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + length);
    source.connect(band).connect(gain).connect(this.master!);
    source.start(time, Math.random());
    source.stop(time + length + 0.02);
  }
}
