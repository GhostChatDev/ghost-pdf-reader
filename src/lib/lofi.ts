// A small lofi generator built on the Web Audio API: warm chords, a soft beat and
// vinyl crackle, made live in the browser. No audio file is downloaded or uploaded.

export type LofiMood = 'calm' | 'rain' | 'night' | 'sunny' | 'create' | 'glow' | 'lift';

export interface LofiMoodSettings {
  label: string;
  description: string;
  bpm: number;
  chords: number[][]; // MIDI notes for a 4-chord loop
  roots: number[]; // the bass note under each chord
  chordSteps: 16 | 32; // sixteenths per chord: one bar or two
  rain: number; // level of the rain in the crackle bed
  swing: number; // how late every second sixteenth comes
  brightness: number; // lowpass cutoff for the chords (Hz)
  wave: 'triangle' | 'sine'; // the chords' tone
  kick: number[]; // sixteenths of a bar
  snare: number[];
  hatEvery: 1 | 2 | 4;
  bass: number[]; // sixteenths of a chord where the bass plays
  arp: 0 | 2 | 4; // sparkle notes every this many sixteenths (0: none)
  lead: number; // chance of a little melody note at the end of a bar
  drums: number; // drum level, 1 = the calm moods' level
}

// The three calm moods share the original beat: kick, snare, swung hats, a held bass and a chord every two bars
const CALM_BEAT: Omit<LofiMoodSettings, 'label' | 'description' | 'bpm' | 'chords' | 'roots' | 'rain'> = {
  chordSteps: 32, swing: 0.12, brightness: 2200, wave: 'triangle', kick: [0, 10], snare: [4, 12], hatEvery: 2, bass: [0], arp: 0, lead: 0.5, drums: 1,
};
const under = (chords: number[][]) => chords.map((chord) => chord[0] - 12);
const CALM = [[57, 60, 64, 67], [53, 57, 60, 64], [50, 53, 57, 60], [55, 59, 62, 65]];
const RAIN = [[52, 55, 59, 62], [48, 52, 55, 59], [45, 48, 52, 55], [47, 50, 54, 57]];
const NIGHT = [[50, 53, 57, 60], [55, 58, 62, 65], [48, 51, 55, 58], [53, 57, 60, 64]];

export const LOFI_MOODS: Record<LofiMood, LofiMoodSettings> = {
  calm: { label: 'Calm study', description: 'Soft chords and a slow, easy beat.', bpm: 74, chords: CALM, roots: under(CALM), rain: 0, ...CALM_BEAT },
  rain: { label: 'Rainy window', description: 'Gentle chords with rain outside.', bpm: 68, chords: RAIN, roots: under(RAIN), rain: 0.05, ...CALM_BEAT },
  night: { label: 'Late night', description: 'Slow and quiet, for late reading.', bpm: 62, chords: NIGHT, roots: under(NIGHT), rain: 0.02, ...CALM_BEAT },
  // G major, bright and bouncy: Gmaj7, Dadd9, Em7, Cmaj7, a new chord every bar, a skipping kick and bass
  sunny: {
    label: 'Sunny', description: 'Bright and bouncy, like sunshine.', bpm: 90,
    chords: [[62, 66, 67, 71], [62, 64, 66, 69], [62, 64, 67, 71], [60, 64, 67, 71]], roots: [43, 38, 40, 36],
    chordSteps: 16, rain: 0, swing: 0.08, brightness: 3000, wave: 'triangle',
    kick: [0, 7, 10], snare: [4, 12], hatEvery: 2, bass: [0, 6, 8], arp: 4, lead: 0.6, drums: 0.9,
  },
  // E-flat major, warm and steady: Ebmaj7, Cm7, Abmaj7, Bb7, kick on 1 and 3, a walking bass
  create: {
    label: 'Create', description: 'Warm and steady, for making things.', bpm: 84,
    chords: [[51, 55, 58, 62], [48, 51, 55, 58], [56, 60, 63, 67], [58, 62, 65, 68]], roots: [39, 36, 44, 46],
    chordSteps: 32, rain: 0, swing: 0.1, brightness: 2500, wave: 'triangle',
    kick: [0, 8], snare: [4, 12], hatEvery: 2, bass: [0, 10, 16, 26], arp: 0, lead: 0.35, drums: 0.95,
  },
  // B-flat major, dreamy: soft sine chords, half-time drums and rising sparkle notes every eighth
  glow: {
    label: 'Glow', description: 'Dreamy chords and sparkly notes.', bpm: 80,
    chords: [[58, 62, 65, 69], [55, 58, 62, 67], [51, 55, 58, 62], [53, 57, 60, 65]], roots: [46, 43, 39, 41],
    chordSteps: 32, rain: 0, swing: 0.06, brightness: 2800, wave: 'sine',
    kick: [0], snare: [8], hatEvery: 4, bass: [0, 16], arp: 2, lead: 0.25, drums: 0.75,
  },
  // C major, the most lift: Fmaj7, G7, Em7, Am7, sixteenth hats (quiet), a busy bass and more melody
  lift: {
    label: 'Lift', description: 'Upbeat and lively, with soft drums.', bpm: 96,
    chords: [[60, 64, 65, 69], [62, 65, 67, 71], [59, 62, 64, 67], [60, 64, 67, 69]], roots: [41, 43, 40, 45],
    chordSteps: 16, rain: 0, swing: 0.05, brightness: 3100, wave: 'triangle',
    kick: [0, 6, 10], snare: [4, 12], hatEvery: 1, bass: [0, 3, 8, 11], arp: 0, lead: 0.8, drums: 0.85,
  },
};

export const LOFI_MOOD_KEY = 'pipreader.lofi.mood';

/** A saved or picked value as a mood; anything unknown is Calm study. */
export function moodFrom(value: unknown): LofiMood {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(LOFI_MOODS, value) ? value as LofiMood : 'calm';
}

type MoodStore = Pick<Storage, 'getItem' | 'setItem'>;
function browserStore(): MoodStore | null {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}
export function savedMood(storage: MoodStore | null = browserStore()): LofiMood {
  try { return moodFrom(storage?.getItem(LOFI_MOOD_KEY)); } catch { return 'calm'; }
}
export function saveMood(mood: LofiMood, storage: MoodStore | null = browserStore()) {
  try { storage?.setItem(LOFI_MOOD_KEY, mood); } catch { /* storage unavailable */ }
}

const freq = (note: number) => 440 * 2 ** ((note - 69) / 12);

export class LofiPlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private noise: AudioBuffer | null = null;
  private bed: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  // Every note of the mood that's playing goes through its lane; switching moods fades the old lane out.
  private lane: { keys: GainNode; air: GainNode } | null = null;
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
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      this.filter.connect(this.master).connect(this.ctx.destination);
      this.noise = this.makeNoise();
    }
    await this.ctx.resume();
    if (this.playing) return;
    this.filter!.frequency.value = LOFI_MOODS[this.mood].brightness;
    this.master!.gain.setTargetAtTime(this.volume * 0.6, this.ctx.currentTime, 0.4);
    this.openLane();
    this.startBed();
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 50);
  }

  stop() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    this.stopBed(0.15);
    this.closeLane();
    if (this.ctx) window.setTimeout(() => { if (!this.playing) void this.ctx?.suspend(); }, 700);
  }

  setVolume(value: number) {
    this.volume = Math.min(1, Math.max(0, value));
    if (this.ctx && this.master && this.playing) this.master.gain.setTargetAtTime(this.volume * 0.6, this.ctx.currentTime, 0.1);
  }

  /** Switch moods; while playing, the old mood fades out as the new one starts on its first chord. */
  setMood(mood: LofiMood) {
    if (mood === this.mood) return;
    this.mood = mood;
    if (!this.playing || !this.ctx) return;
    this.closeLane();
    this.openLane();
    this.filter!.frequency.setTargetAtTime(LOFI_MOODS[mood].brightness, this.ctx.currentTime, 0.2);
    this.stopBed(0.1);
    this.startBed();
    this.step = 0;
  }

  private openLane() {
    const ctx = this.ctx!;
    const keys = ctx.createGain();
    keys.connect(this.filter!);
    const air = ctx.createGain();
    air.connect(this.master!);
    this.lane = { keys, air };
  }

  private closeLane() {
    const lane = this.lane;
    this.lane = null;
    if (!lane || !this.ctx) return;
    lane.keys.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    lane.air.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    window.setTimeout(() => { lane.keys.disconnect(); lane.air.disconnect(); }, 1000);
  }

  private makeNoise() {
    const ctx = this.ctx!;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  // Vinyl crackle and optional rain: looped, quiet, filtered noise that fades in and out
  private startBed() {
    const ctx = this.ctx!;
    const { rain } = LOFI_MOODS[this.mood];
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = rain ? 1200 : 3500;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(0.012 + rain, ctx.currentTime, 0.15);
    source.connect(band).connect(gain).connect(this.master!);
    source.start();
    this.bed = { source, gain };
  }

  private stopBed(fade: number) {
    const bed = this.bed;
    this.bed = null;
    if (!bed || !this.ctx) return;
    bed.gain.gain.setTargetAtTime(0, this.ctx.currentTime, fade);
    window.setTimeout(() => { try { bed.source.stop(); } catch { /* already stopped */ } }, 700);
  }

  private schedule() {
    const ctx = this.ctx!;
    const { bpm, swing } = LOFI_MOODS[this.mood];
    const sixteenth = 60 / bpm / 4;
    while (this.nextTime < ctx.currentTime + 0.2) {
      this.playStep(this.step, this.nextTime, sixteenth);
      // Swing: every second sixteenth comes a little late
      this.nextTime += sixteenth * (this.step % 2 === 0 ? 1 + swing : 1 - swing);
      this.step = (this.step + 1) % 128;
    }
  }

  private playStep(step: number, time: number, sixteenth: number) {
    const m = LOFI_MOODS[this.mood];
    const inBar = step % 16;
    const inChord = step % m.chordSteps;
    const which = Math.floor(step / m.chordSteps) % m.chords.length;
    const chord = m.chords[which];
    if (inChord === 0) chord.forEach((note, i) => this.keys(freq(note), time + i * 0.02, sixteenth * (m.chordSteps - 2), 0.06, m.wave));
    const bassAt = m.bass.indexOf(inChord);
    if (bassAt >= 0) {
      const gap = (m.bass[bassAt + 1] ?? m.chordSteps) - inChord;
      this.keys(freq(m.roots[which]), time, sixteenth * (gap - Math.min(2, gap / 4)), 0.09);
    }
    if (m.arp && inChord % m.arp === 0) {
      const n = inChord / m.arp;
      const note = chord[n % chord.length] + 12 + (Math.floor(n / chord.length) % 2) * 12;
      this.keys(freq(note), time, sixteenth * m.arp * 1.5, 0.028, 'sine');
    }
    if (m.kick.includes(inBar)) this.kick(time, m.drums);
    if (m.snare.includes(inBar)) this.snare(time, m.drums);
    if (inBar % m.hatEvery === 0) this.hat(time, (inBar % 4 === 2 ? 0.05 : inBar % 2 ? 0.018 : 0.025) * m.drums);
    if (inBar === 14 && Math.random() < m.lead) {
      this.keys(freq(chord[Math.floor(Math.random() * chord.length)] + 12), time, sixteenth * 6, 0.04);
    }
  }

  private keys(hz: number, time: number, length: number, level = 0.06, wave: OscillatorType = 'triangle') {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.value = hz;
    osc.detune.value = Math.random() * 8 - 4;
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
    osc.connect(gain).connect(this.lane!.keys);
    osc.start(time);
    osc.stop(time + length + 0.05);
  }

  private kick(time: number, level: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(120, time);
    osc.frequency.exponentialRampToValueAtTime(45, time + 0.15);
    gain.gain.setValueAtTime(0.35 * level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.3);
    osc.connect(gain).connect(this.lane!.keys);
    osc.start(time);
    osc.stop(time + 0.32);
  }

  private snare(time: number, level: number) { this.noiseHit(time, 1800, 0.12, 0.18 * level); }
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
    source.connect(band).connect(gain).connect(this.lane!.air);
    source.start(time, Math.random());
    source.stop(time + length + 0.02);
  }
}
