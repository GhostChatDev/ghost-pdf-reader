import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import type { IncomingMessage, ServerResponse } from 'node:http';

export default defineConfig(async ({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const ai = await import('./server/ai-route.js');
  for (const key of ['OPENROUTER_API_KEY', 'OPENROUTER_MODEL', 'PORT']) {
    if (env[key]) process.env[key] = env[key];
  }
  return {
    // Relative asset paths so the built app loads at the site root and under /ghost-pdf-reader/ on GitHub Pages.
    base: './',
    plugins: [react(), {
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
