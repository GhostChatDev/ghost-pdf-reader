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
    plugins: [react(), {
      name: 'local-document-ai',
      configureServer(server) {
        server.middlewares.use('/api/ask-document', (request: IncomingMessage, response: ServerResponse) => {
          void ai.handleAiRequest(request, response);
        });
      },
    }],
    // Relative paths: works at the domain root and in the GitHub Pages subfolder /ghost-pdf-reader/.
    base: './',
    build: { chunkSizeWarningLimit: 1600 },
  };
});
