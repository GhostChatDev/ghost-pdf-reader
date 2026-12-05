# Read aloud: how the page talks to the apps

In a browser, PipReader reads with the browser's voice (`speechSynthesis`), one sentence at a time.

Inside the PipReader apps (iPhone, iPad, Mac, Android), the app's own voice reads instead. A phone pauses a page's
scripts when the screen locks or the app goes to the background, so the page can't feed the voice one sentence at a
time there: the app gets the whole queue at once and reads it by itself, and the lock screen (Apple) or the
notification (Android) can pause and play it.

The code is `src/lib/speech.ts` (`nativeSpeech`, `createReader`) and `src/components/ReadAloudBar.tsx`.

## What the app offers the page

`window.PipReaderSpeech`, before the page's scripts run, with these functions (all four are needed; `rate` is optional):

| Function | What the app does |
|---|---|
| `speak(id, job)` | Replaces whatever it was reading and reads `job` (a JSON string, below) from `job.start`. |
| `pause()` | Pauses after or within the current sentence. |
| `resume()` | Goes on from the current sentence. |
| `stop()` | Stops and forgets the queue (the bar was closed). |
| `rate(value)` | Optional: changes the speed (0.25 to 2) without starting over. Without it, the page sends `speak` again. |

`job`:

```json
{ "sentences": ["First sentence.", "Second one."], "pages": [1, 1], "lang": "en-US", "rate": 1, "title": "Book.pdf", "start": 0 }
```

- `sentences` are short (at most 220 characters each), up to about 200,000 characters in all (about 4 hours).
- `pages[i]` is the page of `sentences[i]`, for the lock screen's "Page 12".
- `rate` 1 is the normal speed. On Apple, `AVSpeechUtteranceDefaultSpeechRate × rate`; on Android, `setSpeechRate(rate)`.

## What the app tells the page

The app calls `window.__pipSpeech(event)` (Apple: `evaluateJavaScript`; Android: `evaluateJavascript` on the main
thread), with the `id` it was given:

| Event | When |
|---|---|
| `{ id, type: "sentence", index }` | A sentence starts. Also sent again when the app comes back to the front, so the bar and the page catch up after the screen was locked. |
| `{ id, type: "paused" }` / `{ id, type: "resumed" }` | Paused or played from the lock screen or the notification. |
| `{ id, type: "done" }` | The last sentence ended. |
| `{ id, type: "error", message }` | The voice failed. |

An event with an older `id` is ignored by the page, so a late event from a reading that was replaced never moves the
bar.
