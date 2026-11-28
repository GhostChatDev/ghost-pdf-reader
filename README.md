# Ghost Reader

A private, local-first React 19 + TypeScript + Vite document reader for PDF, TXT, DOCX, CSV and XLSX. Files stay in the current browser tab; refresh clears the library and page drawings. PDF pen/highlighter/eraser strokes support colours, size, opacity, pressure (where available), undo and redo.

## Run

Requires Node 22+. Run `npm install`, then `npm run dev`. Check a production build with `npm run build`.

## Install on a device

Deploy the `dist` directory after `npm run build` to an HTTPS static host. The app includes a web manifest, icon and service worker. On Android/desktop use the browser's **Install app** menu item; on iPhone/iPad use **Share → Add to Home Screen**. After the first complete load, the shell and loaded PDF worker are cached for offline use. Imported documents and drawings are deliberately not persisted. Installation requires a supported browser and HTTPS; iOS does not offer the same install prompt as Chromium.

## Notes and privacy

Notes are downloaded as TXT only when the user presses the download button. The reader itself sends no document to a server and has no ads.

## Optional server-side AI foundation

`server/ai-route.js` is a Node HTTP endpoint at `POST /api/ask-document`. It accepts `{ "question": "...", "chunks": [{ "page": 1, "text": "..." }] }`, up to eight chunks of 8,000 characters each. Copy `.env.example` to a local environment configuration and set the actual key and confirmed model ID on the server. The endpoint returns the provider's token usage and reported `usage.cost` when supplied, without estimating it. It includes input limits, cancellation and a small per-IP rate limit. No browser AI panel is wired to this route yet; configure authentication and a production-ready distributed rate limiter before public launch. Static hosting does not run this Node endpoint.

## Checks

`npm run build`; the repository's Ghost Screenshots workflow performs the real-browser desktop/tablet/phone checks.

---
<img src="https://ghostchat.tech/icons/ghost-code-dev.png" width="20" height="20" alt="" align="top"> Built by [Ghost Code Dev](https://ghostchat.tech)
