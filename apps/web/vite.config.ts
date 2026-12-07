import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import glbInline from './vite-plugin-glb-inline';
import audioInline from './vite-plugin-audio-inline';
import { createRecognitionMiddleware } from './server/recognition/api.mjs';
import { createScoreLibraryMiddleware } from './server/score-library/api.mjs';

export default defineConfig({
  // GitHub Pages 部署时使用仓库名作为 base 路径, 这里用子域名了，所以直接设置为根路径
  base: '/',
  plugins: [glbInline(), audioInline(), react(), {
    name: 'recognition-lab',
    configureServer(server) {
      server.middlewares.use(createRecognitionMiddleware());
      if (server.config.mode !== 'desktop') {
        server.middlewares.use(createScoreLibraryMiddleware({
          // 资源文件在 Vite root 之外，写入后主动失效模块缓存，确保刷新能读到新数据。
          onLibraryUpdated: () => server.moduleGraph.invalidateAll(),
        }));
      }
    },
  }],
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
