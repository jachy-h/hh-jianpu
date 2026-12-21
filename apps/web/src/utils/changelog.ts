// ============================================================
// changelog.ts — 把 CHANGELOG.md 解析成更新日志页面使用的结构
// ============================================================
import { CHANGELOG_SHARE_SITE_URL, changelogShareCopy } from '../changelogShareConfig';

export interface ChangelogEntry {
  readonly text: string;
  /** 缩进两格的二级条目。 */
  readonly children: readonly string[];
}

export interface ChangelogGroup {
  readonly title: string;
  readonly entries: readonly ChangelogEntry[];
}

export interface ChangelogRelease {
  readonly version: string;
  readonly date: string;
  readonly groups: readonly ChangelogGroup[];
}

export type ChangelogInline =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'strong'; readonly text: string }
  | { readonly type: 'code'; readonly text: string }
  | { readonly type: 'link'; readonly text: string; readonly href: string };

interface MutableEntry {
  text: string;
  children: string[];
}

interface MutableGroup {
  title: string;
  entries: MutableEntry[];
}

interface MutableRelease {
  version: string;
  date: string;
  groups: MutableGroup[];
}

const RELEASE_HEADING = /^##\s+\[?(\d+\.\d+\.\d+)\]?(?:\s+-\s+(\d{4}-\d{2}-\d{2}))?\s*$/;
const ANY_H2_HEADING = /^##\s+/;
const GROUP_HEADING = /^###\s+(.+)$/;
const BULLET_LINE = /^(\s*)-\s+(.+)$/;

const GROUP_TITLES: Readonly<Record<string, string>> = {
  Added: '新增',
  Changed: '变更',
  Fixed: '修复',
  Removed: '移除',
  Technical: '技术',
  Tests: '测试',
};

/**
 * 只保留 `## [x.y.z] - YYYY-MM-DD` 形式的正式版本。
 * `Unreleased`、`版本说明`、`即将到来` 与空版本会被跳过。
 */
export function parseChangelog(raw: string): readonly ChangelogRelease[] {
  const releases: MutableRelease[] = [];
  let release: MutableRelease | null = null;
  let group: MutableGroup | null = null;
  let entry: MutableEntry | null = null;

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trimEnd();

    const releaseMatch = RELEASE_HEADING.exec(line);
    if (releaseMatch) {
      release = { version: releaseMatch[1], date: releaseMatch[2] ?? '', groups: [] };
      releases.push(release);
      group = null;
      entry = null;
      continue;
    }

    if (ANY_H2_HEADING.test(line)) {
      release = null;
      group = null;
      entry = null;
      continue;
    }

    if (!release) continue;

    const groupMatch = GROUP_HEADING.exec(line);
    if (groupMatch) {
      const title = groupMatch[1].trim();
      group = { title: GROUP_TITLES[title] ?? title, entries: [] };
      release.groups.push(group);
      entry = null;
      continue;
    }

    const bulletMatch = BULLET_LINE.exec(line);
    if (bulletMatch && group) {
      const text = bulletMatch[2].trim();
      if (bulletMatch[1].length >= 2 && entry) {
        entry.children.push(text);
      } else {
        entry = { text, children: [] };
        group.entries.push(entry);
      }
    }
  }

  return releases
    .map(item => {
      // 历史记录里出现过同一版本重复写 `### Fixed` 的情况，按标题合并，避免页面出现两个同名分组。
      const groups: MutableGroup[] = [];
      for (const section of item.groups) {
        if (section.entries.length === 0) continue;
        const existing = groups.find(group => group.title === section.title);
        if (existing) {
          existing.entries.push(...section.entries);
        } else {
          groups.push(section);
        }
      }
      return { version: item.version, date: item.date, groups };
    })
    .filter(item => item.groups.length > 0);
}

const INLINE_PATTERN = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|`([^`]+)`|\*\*([^*]+)\*\*/g;

/** 拆出粗体、行内代码和链接，交给 React 安全渲染。 */
export function parseInline(text: string): readonly ChangelogInline[] {
  const segments: ChangelogInline[] = [];
  let cursor = 0;

  for (const match of text.matchAll(INLINE_PATTERN)) {
    const index = match.index ?? 0;
    if (index > cursor) {
      segments.push({ type: 'text', text: text.slice(cursor, index) });
    }

    if (match[1] && match[2]) {
      segments.push({ type: 'link', text: match[1], href: match[2] });
    } else if (match[3]) {
      segments.push({ type: 'code', text: match[3] });
    } else if (match[4]) {
      segments.push({ type: 'strong', text: match[4] });
    }

    cursor = index + match[0].length;
  }

  if (cursor < text.length) {
    segments.push({ type: 'text', text: text.slice(cursor) });
  }

  return segments;
}

/** 把行内标记转为纯文本：粗体与代码保留文字，链接保留文字并补上地址。 */
function inlineToPlainText(text: string): string {
  return parseInline(text)
    .map((segment) => {
      if (segment.type !== 'link') return segment.text;
      return segment.text === segment.href ? segment.href : `${segment.text}（${segment.href}）`;
    })
    .join('');
}

/** 把单个版本格式化为适合粘贴传播的纯文本。 */
export function formatReleaseShareText(release: ChangelogRelease): string {
  const blocks: string[] = [changelogShareCopy.heading(release.version)];
  if (release.date) blocks.push(release.date);

  for (const group of release.groups) {
    const lines: string[] = [group.title];
    for (const entry of group.entries) {
      lines.push(`- ${inlineToPlainText(entry.text)}`);
      for (const child of entry.children) {
        lines.push(`  - ${inlineToPlainText(child)}`);
      }
    }
    blocks.push(lines.join('\n'));
  }

  blocks.push(CHANGELOG_SHARE_SITE_URL);
  return blocks.join('\n\n');
}

export interface ClipboardWriter {
  writeText(text: string): Promise<void>;
}

/** 写入剪贴板；浏览器不支持或写入失败时返回 false。 */
export async function copyReleaseShareText(
  release: ChangelogRelease,
  clipboard: ClipboardWriter | null | undefined,
): Promise<boolean> {
  if (!clipboard || typeof clipboard.writeText !== 'function') return false;
  try {
    await clipboard.writeText(formatReleaseShareText(release));
    return true;
  } catch {
    return false;
  }
}
