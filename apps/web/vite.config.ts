import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import appVersion from './vite-plugin-app-version';
import { createScoreLibraryMiddleware } from './server/score-library/api.mjs';
import { createArtworkStudioMiddleware } from './server/artwork-studio/api.mjs';
import { GOATCOUNTER_COUNT_ENDPOINT } from './src/analyticsConfig';

const dashboardHtmlPath = fileURLToPath(new URL('./dashboard-dist/index.html', import.meta.url));

export default defineConfig({
  // GitHub Pages 部署时使用仓库名作为 base 路径, 这里用子域名了，所以直接设置为根路径
  base: '/',
  plugins: [
    appVersion(),
    react(),
    {
      name: 'dashboard-preview-routes',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const rawUrl = req.url ?? '';
          let pathname: string;
          let search: string;
          try {
            const parsed = new URL(rawUrl, 'http://127.0.0.1');
            pathname = parsed.pathname;
            search = parsed.search;
          } catch {
            next();
            return;
          }
          if (pathname === '/_') {
            res.statusCode = 302;
            res.setHeader('Location', `/_/dashboard/${search}`);
            res.end();
            return;
          }
          if (pathname === '/_/dashboard' || pathname === '/_/dashboard/') {
            if (!fs.existsSync(dashboardHtmlPath)) {
              res.statusCode = 503;
              res.setHeader('Content-Type', 'text/plain; charset=utf-8');
              res.end('站长看板尚未构建，请先运行 pnpm build:dashboard');
              return;
            }
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(fs.readFileSync(dashboardHtmlPath));
            return;
          }
          next();
        });
      },
    },
    {
      name: 'web-hosted-services',
      configureServer(server) {
        // 工作区包的编译结果在 Web 根目录之外。
        server.watcher.add(['core', 'score-view'].map(name =>
          resolve(server.config.root, '../../packages', name, 'dist')
        ));
        server.middlewares.use(createScoreLibraryMiddleware({
          // 资源文件在 Vite root 之外，写入后主动失效模块缓存，确保刷新能读到新数据。
          onLibraryUpdated: () => server.moduleGraph.invalidateAll(),
        }));
        server.middlewares.use(createArtworkStudioMiddleware({
          // 导入新插画会改写 xiaoArtworks.ts，失效模块缓存让实验室选项立即刷新。
          onArtworkImported: () => server.moduleGraph.invalidateAll(),
        }));
      },
      transformIndexHtml() {
        return [
          {
            tag: 'script',
            attrs: {
              async: true,
              'data-goatcounter': GOATCOUNTER_COUNT_ENDPOINT,
              src: '/js/goatcounter-count.js',
            },
          },
          {
            tag: 'script',
            attrs: {
              defer: true,
              src: 'https://static.cloudflareinsights.com/beacon.min.js',
              'data-cf-beacon': JSON.stringify({ token: 'f304920afc06447d822aab215c630631' }),
            },
          },
        ];
      },
    },
  ],
  build: { outDir: 'dist' },
  // 识谱 Worker 会拉进 onnxruntime-web 的大块依赖，必须用 ESM 输出才能代码分割。
  worker: { format: 'es' },
  server: {
    host: '127.0.0.1',
    port: 4000,
    strictPort: true,
  },
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      '@': '/src',
    },
  }
});
