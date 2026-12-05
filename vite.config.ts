import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { cpSync } from 'node:fs';

export default defineConfig(async ({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const ai = await import('./server/ai-route.js');
  for (const key of ['OPENROUTER_API_KEY', 'OPENROUTER_MODEL', 'PORT']) {
    if (env[key]) process.env[key] = env[key];
  }
  return {
    // Relative base: the built site works at / and under a GitHub Pages subpath like /ghost-pdf-reader/.
    base: './',
    plugins: [react(), {
      // Blank books: pdf.js needs its side files (cMaps, standard fonts, the wasm image decoders) next to the site.
      // pdf-setup.ts points pdf.js at dist/pdfjs/<folder>/; the apps copy dist/, so they get them too. None load
      // at startup: pdf.js fetches only the files a book needs.
      name: 'pdfjs-side-files',
      apply: 'build',
      closeBundle() {
        for (const folder of ['cmaps', 'standard_fonts', 'wasm']) cpSync(`node_modules/pdfjs-dist/${folder}`, `dist/pdfjs/${folder}`, { recursive: true });
      },
    }, {
      name: 'local-document-ai',
      configureServer(server) {
        server.middlewares.use('/api/ask-document', (request: IncomingMessage, response: ServerResponse) => {
          void ai.handleAiRequest(request, response);
        });
      },
    }],
    build: { chunkSizeWarningLimit: 1600 },
  };
});
