// More lofi moods (the owner, 30 Nov 2026: "Add more lofi music that boost creativity mood... and dopamine").
// Four upbeat moods join Calm study, Rainy window and Late night: Sunny, Create, Glow and Lift. Each has its own key,
// tempo and beat; names and descriptions are plain words; the picked mood is remembered, and anything unknown falls
// back to Calm study. Switching moods while playing keeps one player and fades the old sound out instead of cutting it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LOFI_MOODS, LOFI_MOOD_KEY, LofiPlayer, moodFrom, saveMood, savedMood } from '../src/lib/lofi.ts';

const OLD = ['calm', 'rain', 'night'];
const NEW = ['sunny', 'create', 'glow', 'lift'];
const intsIn = (list, max) => Array.isArray(list) && list.every((n) => Number.isInteger(n) && n >= 0 && n < max);

test('the picker has the three calm moods and four upbeat ones, in that order', () => {
  assert.deepEqual(Object.keys(LOFI_MOODS), [...OLD, ...NEW]);
  assert.deepEqual(NEW.map((m) => LOFI_MOODS[m].label), ['Sunny', 'Create', 'Glow', 'Lift']);
  assert.deepEqual(OLD.map((m) => LOFI_MOODS[m].label), ['Calm study', 'Rainy window', 'Late night'], 'the old names stay');
});

test('names and descriptions are plain: short, one line, no music jargon', () => {
  for (const [id, mood] of Object.entries(LOFI_MOODS)) {
    assert.match(mood.label, /^[A-Z][a-z]+( [a-z]+)?$/, `${id}: name`);
    assert.ok(mood.label.length <= 14, `${id}: name is short`);
    assert.match(mood.description, /^[A-Z][A-Za-z ,']+\.$/, `${id}: one plain sentence`);
    assert.ok(mood.description.length <= 36, `${id}: description fits one line of the picker (${mood.description.length})`);
    assert.doesNotMatch(mood.description, /bpm|midi|hz|arpeggio|oscillator|swing|tempo|major|minor/i, `${id}: no jargon`);
  }
});

test('every mood has sane sound settings', () => {
  for (const [id, m] of Object.entries(LOFI_MOODS)) {
    assert.ok(m.bpm >= 55 && m.bpm <= 100, `${id}: tempo ${m.bpm}`);
    assert.equal(m.chords.length, 4, `${id}: a four-chord loop`);
    for (const chord of m.chords) {
      assert.ok(chord.length >= 3 && chord.length <= 5, `${id}: chord size`);
      assert.ok(chord.every((n) => Number.isInteger(n) && n >= 45 && n <= 76), `${id}: notes in a soft middle range ${chord}`);
    }
    assert.equal(m.roots.length, m.chords.length, `${id}: a bass note for every chord`);
    assert.ok(m.roots.every((n) => Number.isInteger(n) && n >= 33 && n <= 48), `${id}: bass not too low or high ${m.roots}`);
    assert.ok([16, 32].includes(m.chordSteps), `${id}: one or two bars a chord`);
    assert.ok(m.rain >= 0 && m.rain <= 0.06, `${id}: rain level`);
    assert.ok(m.swing >= 0 && m.swing <= 0.15, `${id}: swing`);
    assert.ok(m.brightness >= 1500 && m.brightness <= 3200, `${id}: soft top end ${m.brightness}`);
    assert.ok(['triangle', 'sine'].includes(m.wave), `${id}: soft tone only (no harsh square or saw)`);
    assert.ok(intsIn(m.kick, 16) && m.kick.includes(0), `${id}: kick steps`);
    assert.ok(intsIn(m.snare, 16) && m.snare.length >= 1, `${id}: snare steps`);
    assert.ok([1, 2, 4].includes(m.hatEvery), `${id}: hats`);
    assert.ok(intsIn(m.bass, m.chordSteps) && m.bass[0] === 0, `${id}: bass starts with the chord`);
    assert.deepEqual([...m.bass].sort((a, b) => a - b), m.bass, `${id}: bass steps in order`);
    assert.ok([0, 2, 4].includes(m.arp), `${id}: sparkle notes`);
    assert.ok(m.lead >= 0 && m.lead <= 1, `${id}: melody chance`);
    assert.ok(m.drums > 0.4 && m.drums <= 1, `${id}: drums never louder than before`);
  }
});

test('the three old moods sound exactly as before', () => {
  const before = { kick: [0, 10], snare: [4, 12], hatEvery: 2, swing: 0.12, brightness: 2200, wave: 'triangle', chordSteps: 32, bass: [0], arp: 0, lead: 0.5, drums: 1 };
  assert.deepEqual({ bpm: LOFI_MOODS.calm.bpm, rain: LOFI_MOODS.calm.rain }, { bpm: 74, rain: 0 });
  assert.deepEqual({ bpm: LOFI_MOODS.rain.bpm, rain: LOFI_MOODS.rain.rain }, { bpm: 68, rain: 0.05 });
  assert.deepEqual({ bpm: LOFI_MOODS.night.bpm, rain: LOFI_MOODS.night.rain }, { bpm: 62, rain: 0.02 });
  assert.deepEqual(LOFI_MOODS.calm.chords[0], [57, 60, 64, 67]);
  for (const id of OLD) for (const [key, value] of Object.entries(before)) assert.deepEqual(LOFI_MOODS[id][key], value, `${id}.${key}`);
  for (const id of OLD) assert.deepEqual(LOFI_MOODS[id].roots, LOFI_MOODS[id].chords.map((c) => c[0] - 12), `${id}: the bass an octave under each chord, as before`);
});

test('each new mood is its own: upbeat tempo, its own key, its own beat; Sunny is bouncy and Lift has the most energy', () => {
  const all = Object.values(LOFI_MOODS);
  assert.equal(new Set(all.map((m) => m.bpm)).size, all.length, 'no two moods share a tempo');
  assert.equal(new Set(all.map((m) => JSON.stringify(m.chords))).size, all.length, 'no two moods share chords');
  assert.equal(new Set(all.map((m) => m.roots[0] % 12)).size, all.length, 'every mood is in its own key (its first bass note differs)');
  const beat = (m) => JSON.stringify([m.kick, m.snare, m.hatEvery, m.bass, m.arp, m.chordSteps]);
  assert.equal(new Set(NEW.map((id) => beat(LOFI_MOODS[id]))).size, NEW.length, 'every new mood has its own beat');
  for (const id of NEW) {
    assert.ok(LOFI_MOODS[id].bpm > LOFI_MOODS.calm.bpm, `${id} is more upbeat than Calm study`);
    assert.ok(beat(LOFI_MOODS[id]) !== beat(LOFI_MOODS.calm), `${id} has a different beat from the old moods`);
  }
  assert.ok(LOFI_MOODS.sunny.bpm >= 88 && LOFI_MOODS.sunny.bpm <= 96, 'Sunny: 88-96');
  assert.ok(Math.max(...all.map((m) => m.bpm)) === LOFI_MOODS.lift.bpm, 'Lift is the fastest');
  assert.ok(LOFI_MOODS.lift.hatEvery === 1 && LOFI_MOODS.lift.drums <= 0.9, 'Lift: busier hats, but softer drums');
  assert.ok(LOFI_MOODS.glow.arp > 0 && LOFI_MOODS.glow.wave === 'sine', 'Glow: sparkly notes over soft chords');
});

test('the picked mood is remembered; unknown or missing values fall back to Calm study', () => {
  const store = new Map();
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  assert.equal(savedMood(storage), 'calm', 'nothing saved yet');
  for (const id of [...OLD, ...NEW]) {
    saveMood(id, storage);
    assert.equal(store.get(LOFI_MOOD_KEY), id);
    assert.equal(savedMood(storage), id);
  }
  assert.equal(LOFI_MOOD_KEY, 'pipreader.lofi.mood', 'choices saved before this change still load');
  for (const bad of ['disco', '', 'Sunny', 'toString', '__proto__', 'constructor', null, undefined, 3]) assert.equal(moodFrom(bad), 'calm', String(bad));
  store.set(LOFI_MOOD_KEY, 'disco');
  assert.equal(savedMood(storage), 'calm');
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(savedMood(broken), 'calm', 'blocked storage never breaks the music');
  assert.doesNotThrow(() => saveMood('glow', broken));
});

// A tiny stand-in for the Web Audio API that records what the player asks for.
function fakeAudio() {
  const made = { contexts: 0, oscillators: [], timers: new Set(), fades: [] };
  const param = (value = 0) => ({ value, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime(v) { this.target = v; } });
  const node = (extra = {}) => ({ connect: (next) => next, disconnect() { this.disconnected = true; }, ...extra });
  class Ctx {
    constructor() { made.contexts += 1; this.currentTime = 0; this.sampleRate = 8000; this.state = 'suspended'; this.destination = node(); }
    async resume() { this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
    createGain() { const g = node({ gain: param(1) }); const set = g.gain.setTargetAtTime; g.gain.setTargetAtTime = function (v, t, c) { made.fades.push({ g, v }); return set.call(this, v, t, c); }; return g; }
    createBiquadFilter() { return node({ frequency: param(350), type: 'lowpass' }); }
    createOscillator() { const o = node({ frequency: param(0), detune: param(0), start() {}, stop() {} }); made.oscillators.push(o); return o; }
    createBuffer(_c, length) { const data = new Float32Array(length); return { getChannelData: () => data }; }
    createBufferSource() { return node({ start() {}, stop() {}, loop: false }); }
  }
  let id = 0;
  globalThis.window = {
    AudioContext: Ctx,
    setInterval: () => { id += 1; made.timers.add(id); return id; },
    clearInterval: (t) => made.timers.delete(t),
    setTimeout: () => 0,
  };
  return made;
}
const hz = (note) => 440 * 2 ** ((note - 69) / 12);
const played = (made, notes) => notes.every((n) => made.oscillators.some((o) => Math.abs(o.frequency.value - hz(n)) < 0.01));

test('switching moods while playing: one player, one timer, the new mood starts at once and the old one fades out', async () => {
  const made = fakeAudio();
  const player = new LofiPlayer();
  await player.start();
  player.ctx.currentTime = 0.05;
  player.schedule();
  assert.ok(played(made, LOFI_MOODS.calm.chords[0]), 'calm plays first');
  for (const mood of ['sunny', 'create', 'glow', 'lift']) {
    const lane = player.lane;
    made.oscillators.length = 0;
    player.setMood(mood);
    assert.notEqual(player.lane, lane, `${mood}: a fresh lane for the new mood`);
    assert.ok(made.fades.some((f) => f.g === lane.keys && f.v === 0), `${mood}: the old notes fade out (no click)`);
    player.ctx.currentTime += 0.3;
    player.schedule();
    assert.ok(played(made, LOFI_MOODS[mood].chords[0]), `${mood}: its first chord plays straight away`);
  }
  assert.equal(made.contexts, 1, 'one audio context');
  assert.equal(made.timers.size, 1, 'one scheduler, never stacked');
  await player.start();
  assert.equal(made.timers.size, 1, 'pressing play again does not stack');
  player.stop();
  assert.equal(made.timers.size, 0, 'stop clears the scheduler');
  assert.equal(player.mood, 'lift');
  delete globalThis.window;
});
