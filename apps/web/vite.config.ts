import { resolve } from 'node:path';
import { defineConfig, normalizePath } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import appVersion from './vite-plugin-app-version';
import { createScoreLibraryMiddleware } from './server/score-library/api.mjs';
import { createArtworkStudioMiddleware } from './server/artwork-studio/api.mjs';
import { buildAnalyticsScriptTags } from './src/analyticsConfig';
import { appShellOutputPath, LAB_MODULE_ROUTES, moduleForPathname } from './src/appRoutes';

const dashboardHtmlPath = fileURLToPath(new URL('./dashboard-dist/index.html', import.meta.url));
const appHtmlPath = fileURLToPath(new URL('./index.html', import.meta.url));
const labsHtmlPath = fileURLToPath(new URL('./labs/index.html', import.meta.url));

export default defineConfig(({ command }) => ({
  // GitHub Pages 部署时使用仓库名作为 base 路径, 这里用子域名了，所以直接设置为根路径
  base: '/',
  plugins: [
    appVersion(),
    react(),
    {
      name: 'module-pages',
      configurePreviewServer(server) {
        // 静态预览需在 SPA 回退前命中实验室各自的入口，保留查询参数。
        server.middlewares.use((req, _res, next) => {
          if (req.url && (req.method === 'GET' || req.method === 'HEAD')) {
            const [path] = req.url.split('?', 1);
            const route = path.replace(/\/$/, '');
            if (LAB_MODULE_ROUTES.includes(route)) {
              req.url = '/' + appShellOutputPath(route) + req.url.slice(path.length);
            }
          }
          next();
        });
      },
      configureServer(server) {
        // 实验室路径始终由 labs 入口 HTML 承载，避免落到主应用的 SPA 回退页。
        server.middlewares.use((req, res, next) => {
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            next();
            return;
          }
          const accept = req.headers.accept ?? '';
          if (!accept.includes('text/html')) {
            next();
            return;
          }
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
          if (moduleForPathname(pathname) === 'labs') {
            req.url = `/labs/index.html${search}`;
          }
          next();
        });
      },
    },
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
      name: 'classroom-pages',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const rawUrl = req.url ?? '';
          let pathname: string;
          try {
            pathname = new URL(rawUrl, 'http://127.0.0.1').pathname;
          } catch {
            next();
            return;
          }
          const match = /^\/classroom(?:\/([a-z0-9-]+))?\/?$/.exec(pathname);
          if (!match) {
            next();
            return;
          }
          const slug = match[1] ?? '';
          const root = server.config.root;
          const styleHrefs = [
            `/@fs/${normalizePath(resolve(root, '../../packages/score-view/dist/colors.css'))}`,
            '/src/index.css',
            '/src/pages/labs.css',
            '/src/pages/instrument-follow.css',
            `/@fs/${normalizePath(resolve(root, '../../packages/score-view/dist/style.css'))}`,
            '/src/classroom/classroom.css',
          ];
          void server.ssrLoadModule('/src/classroom/render.tsx').then(module => {
            if (!module.CLASSROOM_PAGES_BY_SLUG.has(slug)) {
              next();
              return;
            }
            const html = module.renderClassroomDocument(slug, {
              mode: 'dev',
              scriptSrc: '/src/classroom/client.tsx',
              styleHrefs,
            });
            void server.transformIndexHtml(rawUrl, html).then(transformed => {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'text/html; charset=utf-8');
              res.end(transformed);
            }).catch(next);
          }).catch(next);
        });
      },
    },
    {
      name: 'score-pages',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const rawUrl = req.url ?? '';
          let pathname: string;
          try {
            pathname = new URL(rawUrl, 'http://127.0.0.1').pathname;
          } catch {
            next();
            return;
          }
          if (!pathname.startsWith('/scores')) {
            next();
            return;
          }
          // 分享预览图和公共静态资源继续交给 Vite 的 public 中间件。
          if (pathname.startsWith('/scores/og/')) {
            next();
            return;
          }
          const styleHrefs = ['/src/scores/scores.css'];
          void server.ssrLoadModule('/src/scores/render.tsx').then(module => {
            const model = module.findScorePageModel(pathname);
            if (!model) {
              res.statusCode = 404;
              res.setHeader('Content-Type', 'text/html; charset=utf-8');
              res.end('<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>页面不存在 | 哈哈简谱</title></head><body><h1>404</h1><p>找不到这个公共曲谱页面。</p><p><a href="/scores/">返回公共曲谱目录</a></p></body></html>');
              return;
            }
            const html = module.renderScoreDocument(module.normalizeScorePath(pathname), { styleHrefs });
            void server.transformIndexHtml(rawUrl, html).then(transformed => {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'text/html; charset=utf-8');
              res.end(transformed);
            }).catch(next);
          }).catch(next);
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
      transformIndexHtml(html) {
        // 统计脚本只在生产构建注入，避免本地开发访问计入线上统计。
        if (command !== 'build') return html;
        const scripts = buildAnalyticsScriptTags()
          .map(tag => `    ${tag}`)
          .join('\n');
        return html.replace('</head>', `${scripts}\n  </head>`);
      },
    },
  ],
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        app: appHtmlPath,
        labs: labsHtmlPath,
      },
    },
  },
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
  },
}));
