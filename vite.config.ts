import { defineConfig } from 'vite';
import { version } from './package.json';
import { viteSingleFile } from 'vite-plugin-singlefile';
// `web` : dossier à héberger. `single` : un seul fichier, à ouvrir par double-clic sur PC.
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __VERSION__: JSON.stringify(version) },
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  build: { outDir: mode === 'single' ? 'dist/single' : 'dist/web', chunkSizeWarningLimit: 3000 },
}));
