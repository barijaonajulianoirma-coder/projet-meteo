/**
 * Construit puis sert le site en mode GitHub Pages pour les tests e2e.
 * Utilisé par Playwright (`webServer`) et par `npm run preview:static`.
 */
import { copyFileSync } from 'node:fs';
import process from 'node:process';
import { build, preview } from 'vite';

process.env.VITE_STATIC_DATA = 'true';
process.env.VITE_BASE = '/projet-meteo/';

await build({ logLevel: 'warn' });
copyFileSync('dist/index.html', 'dist/404.html');

await preview({
  preview: {
    port: 4173,
    strictPort: true,
    host: '127.0.0.1',
  },
});
