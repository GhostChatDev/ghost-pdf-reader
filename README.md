# PipReader

A private, local-first React 19 + TypeScript + Vite document reader for PDF, TXT, Markdown (MD), DOCX, CSV, XLSX and any other text-based file. Files stay in the current browser tab; refresh clears the library and page drawings. PDF pen/highlighter/eraser strokes support colours, size, opacity, pressure (where available), undo and redo.

## Run

Requires Node 22+. Run `npm install`, then `npm run dev`. Check a production build with `npm run build`.

## Install on a device

Deploy the `dist` directory after `npm run build` to an HTTPS static host for reader-only use, or use the Node server described below to enable optional AI. The app includes a web manifest, icon and service worker. On Android/desktop use the browser's **Install app** menu item; on iPhone/iPad use **Share → Add to Home Screen**. After the first complete load, the shell and loaded PDF worker are cached for offline use. Imported documents and drawings are deliberately not persisted. Installation requires a supported browser and HTTPS; iOS does not offer the same install prompt as Chromium.

## Notes and privacy

Notes or AI summaries are downloaded as TXT or PDF only after the user edits, previews and presses the download button. The reader itself sends no document to a server and has no ads. The PDF format is limited to one page of basic Latin text; use TXT for complete Unicode notes. AI excerpts are sent only after explicit consent in the AI panel. A provider request already transmitted before cancellation may still incur provider charges.

## Optional server-side AI foundation

`server/ai-route.js` is a Node HTTP endpoint at `POST /api/ask-document`. It accepts `{ "question": "...", "chunks": [{ "page": 1, "text": "..." }] }`, up to eight chunks of 8,000 characters each. Copy `.env.example` to a local environment configuration and set the actual key and confirmed model ID on the server. The endpoint returns the provider's token usage and reported `usage.cost` when supplied, without estimating it. It includes input limits, cancellation and a small per-IP rate limit. The AI panel sends questions, summaries or selected text to this route after the reader explicitly consents. For local use, put the values in `.env` and run `npm run dev`; Vite mounts the server route without exposing the key to the browser. For production, run `npm run build` then `npm start` on a Node 22 host: the server serves `dist` and `/api/ask-document`, listening on `PORT`. `.env` is not read by the standalone production server, so provide secrets through the host's environment. Configure authentication, HTTPS, privacy/consent review and a distributed rate limiter before public launch; the included per-process limiter is not sufficient for a multi-instance public deployment. Static hosting does not run this Node endpoint. The configured model is not assumed to be Qwen: choose and confirm a current model ID yourself. Static hosting does not run this Node endpoint.

## Checks

`npm run build`; the repository's Ghost Screenshots workflow performs the real-browser desktop/tablet/phone checks.

---
<img src="https://ghostchat.tech/icons/ghost-code-dev.png" width="20" height="20" alt="" align="top"> Built by [Ghost Code Dev](https://ghostchat.tech)
