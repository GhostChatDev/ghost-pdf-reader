# PipReader for Android

The same PipReader as the website, built into the app: it works offline, the library (IndexedDB) and settings stay on
the phone, and documents are never uploaded.

## Build and run
```sh
apps/android/build-web.sh        # npm run build → assets/web, draws the icons, builds the APK and runs the unit tests
adb install -r apps/android/app/build/outputs/apk/debug/app-debug.apk
```
Needs Android Studio's Java (build-web.sh finds it) and the Android SDK. Run `build-web.sh` again after any change to
the website, so the app gets it.

## What the app adds to the website
- The built site is served at `https://appassets.androidplatform.net/web/` from the app's assets (a real https origin,
  so IndexedDB, localStorage and the PDF engine's worker work).
- `MainActivity.kt`: links to other sites (Ghost Chat for Ask AI) open in the browser; the file button opens the
  document picker; the reader keeps clear of the status and navigation bars.
- `PageBridge.kt`: exports ("Save notes", PNG, flattened PDF) are saved in Downloads (never over an existing file), and
  Print opens Android's print screen.
- `SpeechBridge.kt`, `ReadAloudService.kt`: read aloud with the phone's own voice (contract: `docs/READ-ALOUD.md`). A
  foreground service reads the page's whole queue by itself, so it goes on with the screen locked or PipReader in the
  background; its media notification shows the document and its page, with pause, play and a sentence back or on.
  Android 13+ asks for the notification when reading starts. Back in front, the page hears where the reading is.
- `PenWebView.kt`, `PenButton.kt`: the S Pen's side button. On its own, Chrome never lets a page see it while the pen
  touches the screen (held as the pen touches down, Chrome keeps the touch for its text selection; pressed later, the
  page sees only "touching"). So on PipReader's own page a pen touch with the button held reaches the page as the
  pen's eraser end (a "pen" with buttons 32), and the "Pen side button erases" setting decides what it does. Inside
  PipReader the button no longer selects text; a long press still does.

## Checks
- Unit tests (`./gradlew testDebugUnitTest`): export file names, read aloud's events, page and speed, and which pen
  touches reach the page as the eraser end.
- Debug builds log the page's console as `PipReaderPage` and read aloud's events as `PipReaderSpeech`, and accept
  `adb shell am start -n tech.ghostchat.pipreader/.MainActivity --es testFile <name in the app's files folder>` to open
  a file through the page's own file button. Neither is in a release build.

## Not done yet
- Opening a PDF shared from another app, and a store release (Google Play account, a private signing key).
