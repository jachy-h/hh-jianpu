import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(ROOT, 'dashboard-dist');

/** 把 Vite 生成的 JS/CSS 内联进单个 HTML，双击即可离线打开。 */
function inlineDashboardHtml(): Plugin {
  return {
    name: 'inline-dashboard-html',
    enforce: 'post',
    closeBundle() {
      const sourceHtml = path.join(OUT_DIR, 'dashboard.html');
      const htmlPath = fs.existsSync(sourceHtml)
        ? sourceHtml
        : path.join(OUT_DIR, 'index.html');
      if (!fs.existsSync(htmlPath)) throw new Error('未找到看板 HTML 输出');
      let html = fs.readFileSync(htmlPath, 'utf8');
      const readAsset = (url: string): string => {
        const relative = url.replace(/^\.?\//, '');
        return fs.readFileSync(path.resolve(OUT_DIR, relative), 'utf8');
      };
      html = html.replace(
        /<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/g,
        (_tag, src: string) => `<script type="module">${readAsset(src).replace(/<\/script/gi, '<\\/script')}</script>`,
      );
      html = html.replace(
        /<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"[^>]*>/g,
        (_tag, href: string) => `<style>${readAsset(href).replace(/<\/style/gi, '<\\/style')}</style>`,
      );
      html = html.replace(/<link\b[^>]*\brel="modulepreload"[^>]*>\s*/g, '');
      const target = path.join(OUT_DIR, 'index.html');
      fs.writeFileSync(target, html);
      for (const entry of fs.readdirSync(OUT_DIR)) {
        if (entry === 'index.html') continue;
        fs.rmSync(path.join(OUT_DIR, entry), { recursive: true, force: true });
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), inlineDashboardHtml()],
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
    cssCodeSplit: false,
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: path.resolve(ROOT, 'dashboard.html'),
      output: { inlineDynamicImports: true },
    },
  },
});
