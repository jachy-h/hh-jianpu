import fs from 'node:fs';
import type { Plugin } from 'vite';

const AUDIO_MIME: Record<string, string> = {
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
};

/**
 * 把 `*.wav?inline` 等音频转成 base64 data URI 字符串。
 *
 * 小工具容器禁止网页网络请求，且独立三维页构建关闭了 publicDir；
 * 音效必须随包内联，运行时再用 decodeAudioData 解析，不能按 URL 读取。
 */
export default function audioInline(): Plugin {
  return {
    name: 'audio-inline',
    enforce: 'pre',
    load(id) {
      const [file, query] = id.split('?');
      if (query !== 'inline') return null;
      const dot = file.lastIndexOf('.');
      const mime = dot >= 0 ? AUDIO_MIME[file.slice(dot).toLowerCase()] : undefined;
      if (!mime) return null;
      const base64 = fs.readFileSync(file).toString('base64');
      return `export default "data:${mime};base64,${base64}";`;
    },
  };
}
