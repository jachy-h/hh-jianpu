import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import glbInline from './vite-plugin-glb-inline';
import audioInline from './vite-plugin-audio-inline';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import fs from 'node:fs';
import path from 'node:path';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * 把三维微缩世界打包成小红书小工具可用的离线产物。
 *
 * 与在线实验室构建的差异：
 * - IIFE 经典脚本，目标 ES2017 / Chrome 61，不使用 module；
 * - 样式、字体与脚本外置，入口直接带静态首屏；
 * - GLB 通过 `?inline` 构建期内联，运行时由 GLTFLoader.parse 解析，
 *   不触发容器禁止的网络请求。
 */
export default defineConfig({
  root: resolve(here, 'labs/beat-visualizer-3d'),
  base: './',
  publicDir: false,
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  plugins: [
    glbInline(),
    audioInline(),
    react(),
    {
      name: 'minitool-classic-entry',
      transformIndexHtml(html) {
        const classic = html
          .replace(/<script\b([^>]*)\bsrc="([^"]+)"([^>]*)><\/script>/gi, (_match, before, src, after) => {
            const attrs = `${before} ${after}`
              .replace(/\btype="module"/gi, '')
              .replace(/\bcrossorigin\b/gi, '')
              .replace(/\s+/g, ' ')
              .trim();
            const defer = /\bdefer\b/i.test(attrs) ? '' : ' defer';
            return `<script${attrs ? ` ${attrs}` : ''}${defer} src="${src}"></script>`;
          })
          .replace(/<link\b[^>]*\brel="modulepreload"[^>]*>\s*/gi, '');
        if (/type="module"|<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/i.test(classic)) {
          throw new Error('minitool HTML still contains module or inline scripts');
        }
        return classic;
      },
    },
    {
      name: 'offline-fetch-guard',
      generateBundle(_options, bundle) {
        const chunk = Object.values(bundle).find(
          (item) => item.type === 'chunk' && item.isEntry,
        );
        if (!chunk || chunk.type !== 'chunk') return;
        const calls = chunk.code.match(/\bfetch\(/g)?.length ?? 0;
        // three 的 FileLoader / ImageBitmapLoader 自带 fetch 代码路径；
        // 本包所有资源都已内联，容器也不允许联网。这里把残留调用替换为
        // 明确的离线失败，避免打包产物里留下可用的网络能力。
        chunk.code = `function __offlineFetch(){return Promise.reject(new Error("offline"));}\n${chunk.code.replace(/\bfetch\(/g, '__offlineFetch(')}`;
        if (calls === 0) this.warn('no fetch call found in three loader code');
      },
    },
    {
      name: 'dependency-inventory',
      generateBundle() {
        const dependencies = [...this.getModuleIds()]
          .map((id) => path.relative(here, id))
          .sort();
        fs.mkdirSync(resolve(here, 'build'), { recursive: true });
        fs.writeFileSync(
          resolve(here, 'build/lab3d-dependencies.json'),
          JSON.stringify(dependencies, null, 2),
        );
      },
    },
  ],
  css: {
    postcss: {
      plugins: [
        tailwindcss({ config: resolve(here, 'tailwind.lab.config.js') }),
        autoprefixer(),
      ],
    },
  },
  build: {
    outDir: resolve(here, 'lab3d-minitool-dist'),
    emptyOutDir: true,
    target: ['es2017', 'chrome61'],
    cssTarget: 'chrome61',
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    sourcemap: false,
    rollupOptions: {
      output: {
        format: 'iife',
        inlineDynamicImports: true,
        entryFileNames: 'app.js',
        assetFileNames: (asset) =>
          asset.name && asset.name.endsWith('.css')
            ? 'style.css'
            : 'assets/[name]-[hash][extname]',
      },
    },
  },
});
