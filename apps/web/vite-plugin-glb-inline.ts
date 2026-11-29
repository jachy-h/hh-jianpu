import fs from 'node:fs';
import type { Plugin } from 'vite';

/**
 * 把 `*.glb?inline` 转成 base64 data URI 字符串。
 *
 * 小工具容器禁止网页网络请求，`GLTFLoader.loadAsync(url)` 会走 fetch / XHR；
 * 模型必须在构建期内联，运行时再用 `GLTFLoader.parse` 解析。
 * Vite 5 的 `?inline` 只覆盖部分资源类型，这里显式接管 GLB。
 */
export default function glbInline(): Plugin {
  return {
    name: 'glb-inline',
    enforce: 'pre',
    load(id) {
      const [file, query] = id.split('?');
      if (query !== 'inline' || !file.endsWith('.glb')) return null;
      const base64 = fs.readFileSync(file).toString('base64');
      return `export default "data:model/gltf-binary;base64,${base64}";`;
    },
  };
}
