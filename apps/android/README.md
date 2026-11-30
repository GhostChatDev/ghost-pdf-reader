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

## Checks
- Unit tests (`./gradlew testDebugUnitTest`): export file names.
- Debug builds log the page's console as `PipReaderPage`, and accept
  `adb shell am start -n tech.ghostchat.pipreader/.MainActivity --es testFile <name in the app's files folder>` to open
  a file through the page's own file button. Neither is in a release build.

## Not done yet
- Opening a PDF shared from another app, and a store release (Google Play account, a private signing key).
