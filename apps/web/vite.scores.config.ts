import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const ROOT = fileURLToPath(new URL('.', import.meta.url));

/** 独立公共曲谱 HTML 页面的样式；不打包主应用脚本或全局 Tailwind。 */
export default defineConfig({
  base: '/',
  publicDir: false,
  build: {
    outDir: 'dist/score-assets',
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(ROOT, 'src/scores/scores.css'),
      output: {
        assetFileNames: asset => asset.name?.endsWith('.css') ? 'scores.css' : 'assets/[name]-[hash][extname]',
      },
    },
  },
});
