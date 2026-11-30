# PipReader for iPhone, iPad and Mac

The same PipReader as the website, built into a native app: it works offline, the library (IndexedDB) and settings stay
on the device, and documents are never uploaded. One set of code (`Shared/`) for iOS, iPadOS and macOS.

## Build and run
```sh
apps/apple/build-web.sh          # npm run build → Web/, draws the icons, generates PipReader.xcodeproj
open apps/apple/PipReader.xcodeproj
```
Pick the **PipReader-iOS** scheme (an iPhone/iPad or the Simulator) or **PipReader-macOS** (this Mac), and Run.
Run `build-web.sh` again after any change to the website, so the app gets it.

## What the app adds to the website
- `WebAssets.swift`: serves the built site at `pipreader://app/` (a real origin, so IndexedDB, localStorage and the
  PDF engine's worker work; only files inside `Web/` are served).
- `ReaderView.swift`: links to other sites (Ghost Chat for Ask AI) open in the browser; exports ("Save notes", PNG,
  flattened PDF) are saved as files (iPhone/iPad: Files › On My iPhone › PipReader; Mac: Downloads); Print prints; on
  the Mac the file button shows an Open panel; the page's alerts and confirms are native dialogs.
- `SpeechBridge.swift`: read aloud with the device's own voice (contract: `docs/READ-ALOUD.md`). The app reads the
  page's whole queue by itself, so it goes on with the screen locked or PipReader in the background (iPhone/iPad:
  background audio); the lock screen and Control Center show the document and its page, and can pause, play and skip a
  sentence. Back in front, the page hears where the reading is.
- Mac: App Sandbox with only what it needs (files the person picks, Downloads, network for "Open link", printing).

## Checks
- `apps/apple/tools/check.sh`: the file server never reads outside `Web/`, exports never overwrite a file, which
  links leave the app, and read aloud's speed and job.
- Debug builds log the page's errors and read aloud's events to the system log ("PipReader page:", "PipReader
  speech:"), and accept `-PipReaderTestFile <name in
  the app's Documents>` to open a file through the page's own file button (the Simulator's file picker ignores
  scripted taps). Neither is in a release build.

## Not done yet
- Opening a PDF from another app ("Open in PipReader"), and a "cut off" note in PipReader itself.
- Store release: needs the Apple Developer account (signing team, App Store Connect), screenshots and privacy labels.
