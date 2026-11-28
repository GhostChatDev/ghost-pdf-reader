# Ghost Reader product brief

## Product definition
- **Working name:** Ghost Reader.
- **Description:** A private, local-first document reader for opening and searching everyday files.
- **Audience:** People who want a focused reading workspace without creating an account.
- **Stage:** Reader MVP, the first stage of the supplied product plan.

## Current scope
- Import PDF, TXT, DOCX, CSV and XLSX by file picker or drag and drop.
- Render PDFs as pages; extract their text for searching.
- Render plain-text and structured documents in a readable paged view.
- Keep a file list during the current visit, with page navigation, zoom and search.
- Explain unsupported formats and file-reading failures clearly.

## Out of scope for this stage
- AI chat, Qwen/OpenRouter, summaries and selected-text explanations.
- Exporting notes, ads, accounts and a server.
- Scanned-document OCR. A scanned PDF can be viewed, but may have no searchable text.

## Platform and privacy
- Modern browsers with JavaScript and Web Workers, at phone, tablet and desktop widths.
- React, TypeScript and Vite; pdf.js, Mammoth and SheetJS parse local files.
- File contents stay in this browser tab. They are not uploaded or persisted. Refreshing clears the current library; no API keys exist in Stage 1.
- Keyboard focus is visible, controls have labels, and reduced-motion preferences are respected.

## Fixed decisions
- Files must never be silently downloaded, uploaded or discarded without a user action.
- Never present simulated AI answers or pretend an unsupported file was read.
- AI must use a secure server route before any hosted public service is added.

## Later stages
AI document questions and summaries; user-triggered exports; polish and large/scanned-document testing; secure launch readiness.
