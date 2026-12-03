// How to turn on the device's own reading voice, for when read aloud has none or speaking fails (the owner, 1 Dec 2026:
// "if they cant listen to it post a tutorial text how to activate device tts"). Only components/VoiceHelp.tsx loads
// this file, and only when the help is shown, so the first load doesn't grow. No runtime imports: the tests load it.

export type Device = 'apple' | 'android' | 'mac' | 'windows';
export const VOICE_STEPS: { id: Device; name: string; steps: string[] }[] = [
  { id: 'apple', name: 'iPhone or iPad', steps: [
    'Open Settings, then Accessibility, then Spoken Content, then Voices.',
    'Choose your language and tap a voice to download it.',
    'Turn the volume up and check that silent mode is off.',
  ] },
  { id: 'android', name: 'Android', steps: [
    'Open Settings, then Accessibility, then Text-to-speech output. On Samsung it is also under General management.',
    'Choose Speech Services by Google as the preferred engine. If it is missing, install it from the Play Store.',
    'Tap the gear next to it, then Install voice data, and download your language.',
  ] },
  { id: 'mac', name: 'Mac', steps: [
    'Open System Settings, then Accessibility, then Spoken Content.',
    'Next to System voice, choose Manage Voices… and tick a voice in your language to download it.',
  ] },
  { id: 'windows', name: 'Windows', steps: [
    'Open Settings, then Time & language, then Speech.',
    'Under Manage voices, choose Add voices and add your language.',
    'Close the browser completely and open it again.',
  ] },
];

// The reader's own device, shown first. An iPad's Safari says it is a Mac, but a Mac has no touch screen.
export function deviceOf(ua: string, touchPoints = 0): Device {
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return 'apple';
  if (/Android/.test(ua)) return 'android';
  if (/Macintosh|Mac OS X/.test(ua)) return 'mac';
  return 'windows';
}

// "a Japanese voice", "an English voice" (the language as the browser names it; none: "a voice").
export const voiceToAdd = (language: string) => !language ? 'a voice' : `${/^(?:[aeio]|u(?!kr|y))/i.test(language) ? 'an' : 'a'} ${language} voice`;

// The voices that can read a language, any region ('ja-JP' also matches Android's 'ja_JP').
export const voicesFor = (voices: SpeechSynthesisVoice[], lang: string) => voices.filter((v) => v.lang.toLowerCase().replace('_', '-').split('-')[0] === lang.toLowerCase().split('-')[0]);

// The browser's voices (for `lang` when given: only English voices read a Japanese book in silence). Chrome fills the
// list late (a voiceschanged event), so wait a moment before deciding there are none. Answers once; returns a function
// that stops waiting.
type Voices = { getVoices(): SpeechSynthesisVoice[]; addEventListener?(type: string, fn: () => void): void; removeEventListener?(type: string, fn: () => void): void };
export function watchVoices(synth: Voices, answer: (voices: SpeechSynthesisVoice[]) => void, ms = 1500, lang = ''): () => void {
  const usable = () => (lang ? voicesFor(synth.getVoices(), lang) : synth.getVoices());
  const now = usable();
  if (now.length) { answer(now); return () => {}; }
  const done = () => { clearTimeout(timer); synth.removeEventListener?.('voiceschanged', changed); };
  const changed = () => { const v = usable(); if (v.length) { done(); answer(v); } };
  const timer = setTimeout(() => { done(); answer(usable()); }, ms);
  synth.addEventListener?.('voiceschanged', changed);
  return done;
}
