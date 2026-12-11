import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import glbInline from './vite-plugin-glb-inline';
import audioInline from './vite-plugin-audio-inline';
import appVersion from './vite-plugin-app-version';
import { createScoreLibraryMiddleware } from './server/score-library/api.mjs';
import { GOATCOUNTER_COUNT_ENDPOINT } from './src/analyticsConfig';

export default defineConfig(({ mode }) => ({
  // GitHub Pages 部署时使用仓库名作为 base 路径, 这里用子域名了，所以直接设置为根路径
  base: '/',
  plugins: [
    glbInline(),
    audioInline(),
    appVersion(),
    react(),
    mode !== 'desktop' && {
      name: 'web-hosted-services',
      configureServer(server) {
        server.middlewares.use(createScoreLibraryMiddleware({
          // 资源文件在 Vite root 之外，写入后主动失效模块缓存，确保刷新能读到新数据。
          onLibraryUpdated: () => server.moduleGraph.invalidateAll(),
        }));
      },
      transformIndexHtml() {
        return [
          { tag: 'link', attrs: { rel: 'preconnect', href: 'https://fonts.googleapis.com' } },
          { tag: 'link', attrs: { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: true } },
          { tag: 'link', attrs: { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600&display=swap' } },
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
  build: { outDir: mode === 'desktop' ? 'desktop-dist' : 'dist' },
  // 识谱 Worker 会拉进 onnxruntime-web 的大块依赖，必须用 ESM 输出才能代码分割。
  worker: { format: 'es' },
  server: {
    host: '127.0.0.1',
    port: mode === 'desktop' ? 4002 : 4000,
    strictPort: true,
  },
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      '@': '/src',
    },
  }
}));
