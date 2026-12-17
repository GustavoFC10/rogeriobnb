import { defineConfig, loadEnv, searchForWorkspaceRoot } from 'vite';
import react from '@vitejs/plugin-react';
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import privateTrip from './api/viagem-privada.js';
import { discoverTrips, tripPayload } from './scripts/viagens.mjs';

export default defineConfig(({ mode }) => {
  const root = process.cwd();
  const env = { ...loadEnv(mode, root, ''), ...process.env };
  const publicTrips = [...discoverTrips(root).values()].filter((trip) => !trip.isPrivate);
  function mount(server) {
    server.middlewares.use(async (req, res, next) => {
      const pathname = req.url?.split('?')[0];
      if (pathname === '/api/viagem-privada') return privateTrip(req, res, env);
      const match = /^\/arquivos\/viagens\/([a-z0-9-]+)\/(capa\.jpg|galerias\.json|(?:fotos|capturas|avaliacoes)\/\d+\.(?:jpg|json))$/.exec(pathname ?? '');
      const trip = match && publicTrips.find(({ id }) => id === match[1]);
      if (!trip) return next();
      try {
        const file = await readFile(join(trip.site, match[2]));
        res.setHeader('Content-Type', match[2].endsWith('.json') ? 'application/json; charset=utf-8' : 'image/jpeg');
        res.end(file);
      } catch (error) {
        res.statusCode = error.code === 'ENOENT' ? 404 : 500;
        res.end();
      }
    });
  }
  return {
    // As capturas em viagens/ também contêm HTML, mas só index.html inicia a aplicação.
    optimizeDeps: { entries: ['index.html'] },
    plugins: [react(), {
      name: 'arquivos-das-viagens',
      configureServer: mount,
      configurePreviewServer: mount,
      writeBundle({ dir }) {
        for (const trip of publicTrips) {
          if (!existsSync(trip.site)) continue;
          const target = resolve(dir, 'arquivos', 'viagens', trip.id);
          mkdirSync(target, { recursive: true });
          cpSync(trip.site, target, { recursive: true });
        }
      },
    }],
    define: { __VIAGENS_PUBLICAS__: JSON.stringify(publicTrips.map(tripPayload)) },
    server: { fs: {
      allow: [searchForWorkspaceRoot(root)],
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/viagens/privadas/**'],
    } },
  };
});
