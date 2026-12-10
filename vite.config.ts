import path from 'path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const API_ROUTES: Record<string, string> = {
  '/api/ia-torneios': '/api/ia-torneios.ts',
  '/api/importar-torneio': '/api/importar-torneio.ts',
  '/api/sync-torneios': '/api/sync-torneios.ts',
};

function lerCorpoRequisicao(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer | string) => {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function vercelApiLocalPlugin(): Plugin {
  return {
    name: 'hub-raquetes-vercel-api-local',
    configureServer(server) {
      // Carrega todas as variáveis do .env (incluindo GEMINI_API_KEY) apenas no processo Node local
      const env = loadEnv(server.config.mode, process.cwd(), '');
      for (const [key, value] of Object.entries(env)) {
        if (process.env[key] === undefined) {
          process.env[key] = value;
        }
      }

      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        const rawUrl = req.url ?? '';
        const pathname = rawUrl.split('?')[0] ?? '';
        const modulePath = API_ROUTES[pathname];
        if (!modulePath) {
          next();
          return;
        }

        try {
          const mod = (await server.ssrLoadModule(modulePath)) as Record<
            string,
            ((request: Request) => Promise<Response>) | undefined
          >;
          const method = (req.method ?? 'GET').toUpperCase();
          const handler = mod[method];

          if (typeof handler !== 'function') {
            res.statusCode = 405;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ ok: false, error: `Método ${method} não suportado.` }));
            return;
          }

          const headers = new Headers();
          for (const [key, val] of Object.entries(req.headers)) {
            if (typeof val === 'string') {
              headers.set(key, val);
            } else if (Array.isArray(val)) {
              headers.set(key, val.join(', '));
            }
          }

          const origin = `http://${req.headers.host || 'localhost:5174'}`;
          const fullUrl = new URL(rawUrl, origin).toString();
          const hasBody = method !== 'GET' && method !== 'HEAD';
          const bodyBuffer = hasBody ? await lerCorpoRequisicao(req) : undefined;

          const webRequest = new Request(fullUrl, {
            method,
            headers,
            body: bodyBuffer && bodyBuffer.length > 0 ? new Uint8Array(bodyBuffer) : undefined,
          });

          const webResponse = await handler(webRequest);
          res.statusCode = webResponse.status;
          webResponse.headers.forEach((value, key) => {
            res.setHeader(key, value);
          });
          const arrayBuf = await webResponse.arrayBuffer();
          res.end(Buffer.from(arrayBuf));
        } catch (err) {
          console.error(`[API local ${pathname}] Erro:`, err);
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(
            JSON.stringify({
              ok: false,
              error: err instanceof Error ? err.message : 'Erro interno na função API local.',
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), vercelApiLocalPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    watch: {
      ignored: ['**/fonte/**', '**/debug/**', '**/letzplay_pagina.html'],
    },
  },
});
