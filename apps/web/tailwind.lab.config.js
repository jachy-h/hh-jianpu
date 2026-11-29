import { fileURLToPath } from 'node:url';
import base from './tailwind.config.js';

const root = fileURLToPath(new URL('.', import.meta.url));

/**
 * 独立三维页面的 Tailwind 配置。
 *
 * 以主应用配置为基础，只扫描独立页面和它复用的 `src` 源码；
 * 使用绝对路径，保证从任意工作目录构建都能收集到完整样式。
 */
export default {
  ...base,
  content: [
    `${root}labs/beat-visualizer-3d/**/*.{html,ts,tsx}`,
    `${root}src/features/beat-visualizer-lab/**/*.{ts,tsx}`,
    `${root}src/components/MusicSymbol/**/*.{ts,tsx}`,
  ],
};
