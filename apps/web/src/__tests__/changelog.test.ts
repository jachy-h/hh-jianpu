import { describe, expect, it, vi } from 'vitest';
import { CHANGELOG_SHARE_SITE_URL } from '../changelogShareConfig';
import {
  copyReleaseShareText,
  formatReleaseShareText,
  parseChangelog,
  parseInline,
} from '../utils/changelog';

const SAMPLE = `# 更新日志

## [Unreleased]

## [1.2.0] - 2026-12-13

### Added
- 新增 **三档评分**，参考 \`recordingScore.ts\`。
  - 优秀、良好、偏差
- 支持 [问题反馈](https://github.com/jachy-h/hh-jianpu/issues/3)。

### Fixed
- 修复播放条遮挡。

## [1.1.0] - 2026-12-01

## [1.0.0] - 2026-11-01

### Changed
- 调整帮助页排版。

### Tests
- 补充回归用例。

---

## 版本说明

### v0.1.0 - MVP
首个可用版本。

## 即将到来

- [ ] 未来的事
`;

describe('parseChangelog', () => {
  it('只保留有内容的正式版本，并按原文顺序返回', () => {
    const releases = parseChangelog(SAMPLE);
    expect(releases.map(release => release.version)).toEqual(['1.2.0', '1.0.0']);
    expect(releases[0].date).toBe('2026-12-13');
    expect(releases[1].date).toBe('2026-11-01');
  });

  it('跳过 Unreleased、空版本、版本说明与即将到来', () => {
    const releases = parseChangelog(SAMPLE);
    expect(releases.some(release => release.version === '1.1.0')).toBe(false);
    expect(releases.flatMap(release => release.groups.map(group => group.title))).toEqual(['新增', '修复', '变更', '测试']);
  });

  it('保留二级列表并挂到上一条目下', () => {
    const [latest] = parseChangelog(SAMPLE);
    const added = latest.groups[0];
    expect(added.entries).toHaveLength(2);
    expect(added.entries[0]).toEqual({ text: '新增 **三档评分**，参考 `recordingScore.ts`。', children: ['优秀、良好、偏差'] });
    expect(added.entries[1].children).toEqual([]);
  });

  it('没有正式版本时返回空数组', () => {
    expect(parseChangelog('# 更新日志\n\n## [Unreleased]\n\n## 版本说明\n')).toEqual([]);
  });

  it('合并同一版本里重复的同名分组', () => {
    const [release] = parseChangelog('## [2.0.0] - 2026-12-13\n\n### Fixed\n- 第一条。\n\n### Fixed\n- 第二条。\n');
    expect(release.groups).toEqual([{ title: '修复', entries: [{ text: '第一条。', children: [] }, { text: '第二条。', children: [] }] }]);
  });
});

describe('formatReleaseShareText', () => {
  it('把单个版本格式化为可直接粘贴的纯文本', () => {
    const [latest] = parseChangelog(SAMPLE);
    expect(formatReleaseShareText(latest)).toBe([
      '哈哈简谱 v1.2.0 更新',
      '',
      '2026-12-13',
      '',
      '新增',
      '- 新增 三档评分，参考 recordingScore.ts。',
      '  - 优秀、良好、偏差',
      '- 支持 问题反馈（https://github.com/jachy-h/hh-jianpu/issues/3）。',
      '',
      '修复',
      '- 修复播放条遮挡。',
      '',
      CHANGELOG_SHARE_SITE_URL,
    ].join('\n'));
  });

  it('没有日期时省略日期行，并按版本内容生成不含其它版本的文本', () => {
    const [release] = parseChangelog('## [2.0.0]\n\n### Fixed\n- 第一条。\n\n### Changed\n- 第二条。\n');
    const text = formatReleaseShareText(release);
    expect(text).toBe([
      '哈哈简谱 v2.0.0 更新',
      '',
      '修复',
      '- 第一条。',
      '',
      '变更',
      '- 第二条。',
      '',
      CHANGELOG_SHARE_SITE_URL,
    ].join('\n'));
    expect(text).not.toContain('v1.2.0');
  });

  it('链接文字与地址相同时不重复输出地址', () => {
    const [release] = parseChangelog('## [2.0.0] - 2026-12-13\n\n### Added\n- 地址 [https://example.com](https://example.com)。\n');
    expect(formatReleaseShareText(release)).toContain('- 地址 https://example.com。');
  });
});

describe('copyReleaseShareText', () => {
  it('只把当前版本内容写入剪贴板并返回成功', async () => {
    const [latest] = parseChangelog(SAMPLE);
    const writeText = vi.fn().mockResolvedValue(undefined);
    await expect(copyReleaseShareText(latest, { writeText })).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(formatReleaseShareText(latest));
    expect(writeText.mock.calls[0][0]).not.toContain('v1.0.0');
  });

  it('剪贴板不可用或写入失败时返回失败', async () => {
    const [latest] = parseChangelog(SAMPLE);
    await expect(copyReleaseShareText(latest, null)).resolves.toBe(false);
    await expect(copyReleaseShareText(latest, { writeText: vi.fn().mockRejectedValue(new Error('denied')) })).resolves.toBe(false);
  });
});

describe('parseInline', () => {
  it('拆出粗体、行内代码与链接', () => {
    expect(parseInline('新增 **三档评分**，参考 `recordingScore.ts`，见 [问题反馈](https://example.com/a)。')).toEqual([
      { type: 'text', text: '新增 ' },
      { type: 'strong', text: '三档评分' },
      { type: 'text', text: '，参考 ' },
      { type: 'code', text: 'recordingScore.ts' },
      { type: 'text', text: '，见 ' },
      { type: 'link', text: '问题反馈', href: 'https://example.com/a' },
      { type: 'text', text: '。' },
    ]);
  });

  it('没有标记时原样返回文本，空字符串返回空数组', () => {
    expect(parseInline('普通文本')).toEqual([{ type: 'text', text: '普通文本' }]);
    expect(parseInline('')).toEqual([]);
  });
});
