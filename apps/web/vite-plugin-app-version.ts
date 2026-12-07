import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

interface AppVersionInfo {
  readonly version: string;
  readonly buildId: string;
}

const rootPackage = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as { version: string };

// CI 用提交号和运行号区分每次部署；本地构建用时间戳兜底。
const buildId = process.env.GITHUB_RUN_ID
  ? `${(process.env.GITHUB_SHA ?? '').slice(0, 7)}-${process.env.GITHUB_RUN_ID}`
  : Date.now().toString(36);

const versionInfo: AppVersionInfo = {
  version: `v${rootPackage.version}`,
  buildId,
};

/**
 * 写入构建版本指纹：
 * - dist/version.json 供页面运行期校验线上版本；
 * - index.html 的 meta 供当前页面读取自己加载的版本。
 */
export default function appVersionPlugin(): Plugin {
  return {
    name: 'hh-jianpu-app-version',
    transformIndexHtml(html) {
      return html.replace(
        '</head>',
        `    <meta name="app-version" content="${versionInfo.version}" />\n` +
          `    <meta name="app-build-id" content="${versionInfo.buildId}" />\n` +
          '  </head>',
      );
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: `${JSON.stringify(versionInfo, null, 2)}\n`,
      });
    },
  };
}
