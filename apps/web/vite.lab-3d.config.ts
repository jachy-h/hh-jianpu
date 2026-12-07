import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import glbInline from './vite-plugin-glb-inline';
import audioInline from './vite-plugin-audio-inline';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * 三维微缩世界的独立构建。
 *
 * 入口是 `labs/beat-visualizer-3d/index.html`，输出到
 * `dist/labs/beat-visualizer-3d/`。使用相对 base，并把图片、模型与字体
 * 内联进产物，整个目录可以直接拷走部署。
 */
export default defineConfig(({ mode }) => ({
  root: resolve(here, 'labs/beat-visualizer-3d'),
  base: './',
  publicDir: false,
  plugins: [glbInline(), audioInline(), react()],
  css: {
    postcss: {
      plugins: [
        tailwindcss({ config: resolve(here, 'tailwind.lab.config.js') }),
        autoprefixer(),
      ],
    },
  },
  build: {
    outDir: resolve(here, mode === 'desktop' ? 'desktop-dist' : 'dist', 'labs/beat-visualizer-3d'),
    emptyOutDir: true,
    target: ['es2017', 'chrome61'],
    cssTarget: 'chrome61',
    assetsInlineLimit: 1024 * 1024,
    sourcemap: false,
  },
}));
