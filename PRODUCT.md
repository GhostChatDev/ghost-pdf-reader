# PipReader product brief

## Product definition
- **Working name:** PipReader.
- **Description:** A private, local-first document reader for opening and searching everyday files.
- **Audience:** People who want a focused reading workspace without creating an account.
- **Stage:** Reader and AI MVP, with basic exports and launch configuration. Public launch still requires the safeguards below.

## Current scope
- Import PDF, TXT, MD (Markdown), DOCX, CSV, XLSX and any other text-based file by file picker or drag and drop.
- Render PDFs as pages; extract their text for searching.
- Render Markdown and all other plain-text/structured documents in a readable paged view.
- Keep a file list during the current visit, with page navigation, zoom and search.
- Explain file-reading failures clearly.

## Current AI and export scope
- Optional document questions, summaries and selected-text explanations use a configurable OpenRouter model through the server route, with page excerpts and cancellation.
- Notes and AI answers can be previewed and downloaded as TXT or a one-page basic-Latin PDF.
- Accounts, ads and scanned-document OCR remain out of scope. A scanned PDF can be viewed, but may have no searchable text.

## Public launch requirements
- Add authentication, HTTPS, a distributed rate limiter and a reviewed privacy notice before exposing the AI server publicly. The included per-process rate limit is only a basic safeguard.
- No ad integration is included. Any future ad provider requires clear labelling and privacy/consent review, and must never delay or lose an export.

## Platform and privacy
- Modern browsers with JavaScript and Web Workers, at phone, tablet and desktop widths.
- React, TypeScript and Vite; pdf.js, Mammoth and SheetJS parse local files.
- File contents stay on this device. Opened files and their reading state are kept in this browser's IndexedDB so the library survives a refresh; removing a document deletes its stored copy. Nothing is uploaded. If IndexedDB is unavailable or full, the app warns once and keeps the library for the current tab only.
- Keyboard focus is visible, controls have labels, and reduced-motion preferences are respected.

## Fixed decisions
- Files must never be silently downloaded, uploaded or discarded without a user action.
- Never present simulated AI answers or pretend an unsupported file was read.
- AI must use a secure server route before any hosted public service is added.

## Later stages
AI document questions and summaries; user-triggered exports; polish and large/scanned-document testing; secure launch readiness.
