// ============================================================
// changelogShareConfig.ts — 更新日志单版本复制分享的固定文案与配置
// ============================================================
import { SHARE_CARD_SITE_URL } from './components/ShareCard/share-card-utils';

/** 分享文本末尾附带的站点地址。 */
export const CHANGELOG_SHARE_SITE_URL = `https://${SHARE_CARD_SITE_URL}/`;

/** 复制成功或失败后，按钮恢复默认文案的等待时间。 */
export const CHANGELOG_SHARE_COPY_RESET_MS = 2000;

export type ChangelogCopyState = 'idle' | 'copied' | 'error';

export const changelogShareCopy = {
  heading: (version: string) => `哈哈简谱 v${version} 更新`,
  labels: {
    idle: '复制',
    copied: '已复制',
    error: '复制失败',
  } satisfies Record<ChangelogCopyState, string>,
  ariaLabel: (version: string, label: string) => `复制 v${version} 的更新内容：${label}`,
  tooltip: (version: string) => `复制 v${version} 的更新内容`,
} as const;
