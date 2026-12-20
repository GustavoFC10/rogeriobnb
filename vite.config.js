import { defineConfig, loadEnv, searchForWorkspaceRoot } from 'vite';
import react from '@vitejs/plugin-react';
import groupApi from './api/grupos.js';
import interactionsApi from './api/interacoes.js';

export default defineConfig(({ mode }) => {
  const root = process.cwd();
  const env = { ...loadEnv(mode, root, ''), ...process.env };
  function mount(server) {
    server.middlewares.use(async (req, res, next) => {
      const pathname = req.url?.split('?')[0];
      if (pathname === '/api/grupos') return groupApi(req, res, env);
      if (pathname === '/api/interacoes') return interactionsApi(req, res, env);
      return next();
    });
  }
  return {
    // As capturas em viagens/ também contêm HTML, mas só index.html inicia a aplicação.
    optimizeDeps: { entries: ['index.html'] },
    plugins: [react(), { name: 'api-de-grupos', configureServer: mount, configurePreviewServer: mount }],
    server: { fs: {
      allow: [searchForWorkspaceRoot(root)],
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/viagens/**'],
    } },
  };
});
