import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import appVersion from './vite-plugin-app-version';
import { createScoreLibraryMiddleware } from './server/score-library/api.mjs';
import { createArtworkStudioMiddleware } from './server/artwork-studio/api.mjs';
import { GOATCOUNTER_COUNT_ENDPOINT } from './src/analyticsConfig';

export default defineConfig({
  // GitHub Pages 部署时使用仓库名作为 base 路径, 这里用子域名了，所以直接设置为根路径
  base: '/',
  plugins: [
    appVersion(),
    react(),
    {
      name: 'web-hosted-services',
      configureServer(server) {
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
    alias: [
      { find: /^@hh-jianpu\/core$/, replacement: fileURLToPath(new URL('../../packages/core/src/index.ts', import.meta.url)) },
      { find: /^@hh-jianpu\/score-view$/, replacement: fileURLToPath(new URL('../../packages/score-view/src/index.ts', import.meta.url)) },
      { find: '@', replacement: '/src' },
    ],
  }
});
