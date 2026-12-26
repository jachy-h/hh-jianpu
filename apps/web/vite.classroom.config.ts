import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const ROOT = fileURLToPath(new URL('.', import.meta.url));

/** 独立教室 HTML 页面的交互脚本与样式；不影响主应用 HashRouter。 */
export default defineConfig({
  base: '/',
  publicDir: false,
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: { '@': '/src' },
  },
  build: {
    // 主站构建已清空 dist。共享同名内容哈希资源，保留独立教室入口。
    outDir: 'dist',
    emptyOutDir: false,
    cssCodeSplit: false,
    rollupOptions: {
      input: resolve(ROOT, 'src/classroom/client.tsx'),
      output: {
        entryFileNames: 'classroom-assets/classroom.js',
        chunkFileNames: 'classroom-assets/chunks/[name]-[hash].js',
        assetFileNames: asset => asset.name?.endsWith('.css') ? 'classroom-assets/classroom.css' : 'assets/[name]-[hash][extname]',
        inlineDynamicImports: true,
      },
    },
  },
  worker: { format: 'es' },
});
