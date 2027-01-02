import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { BUILTIN_SCORES, toCommunityScoreEntry } from '../catalog';
import { ScoreRow } from '../components/ScoreRow';
import { ToolsPage, TunerPage } from '../pages/ToolPages';

function renderWithRouter(node: React.ReactNode): string {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    return renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);
  } finally {
    consoleError.mockRestore();
  }
}

describe('M 站曲谱行组件', () => {
  it('输出真实曲谱信息与可访问链接', () => {
    const score = BUILTIN_SCORES[0]!;
    const html = renderWithRouter(<ScoreRow score={score} />);
    expect(html).toContain('m-score-head');
    expect(html).toContain('m-score-title');
    expect(html).toContain('茉莉花');
    expect(html).toContain('m-score-meta');
    expect(html).toContain('江苏民歌 · ♩=72');
    expect(html).not.toContain('八孔洞箫');
    expect(html).toContain('入门');
    expect(html).toContain(`href="/score/${score.id}"`);
  });

  it('跟练模式带直达参数与进入箭头', () => {
    const score = BUILTIN_SCORES[0]!;
    const html = renderWithRouter(<ScoreRow score={score} mode="practice" compactMeta />);
    expect(html).toContain(`href="/score/${score.id}?mode=practice"`);
    expect(html).toContain('chevron_right');
    expect(html).not.toContain('入门');
    expect(html).not.toContain('八孔洞箫');
  });

  it('非精选社区曲谱显示小标记并链接到社区打开入口', () => {
    const entry = toCommunityScoreEntry({
      id: 'community-1',
      short_id: 'c_original',
      title: '原创小调',
      version: 1,
      updated_at: '2027-01-02T00:00:00Z',
      nickname: '小明',
      source: 'Q 3 5 6 1 | 5 3 2 - ||',
    });
    const html = renderWithRouter(
      <ScoreRow score={entry} to={`/score/community/${entry.communityShortId}`} />,
    );
    expect(html).toContain('href="/score/community/c_original"');
    expect(html).toContain('m-tone-pill--blue');
    expect(html).toContain('>社区<');
    expect(html).toContain('小明');
  });
});

describe('M 站音准测评小工具', () => {
  it('小工具入口使用音准测评，并复用播放页的校准面板', () => {
    const index = renderWithRouter(<ToolsPage />);
    expect(index).toContain('href="/tools/tuner"');
    expect(index).toContain('音准测评');
    expect(index).not.toContain('音准检测');

    const page = renderWithRouter(<TunerPage />);
    expect(page).toContain('m-calibration');
    expect(page).toContain('开启麦克风开始校准');
    expect(page).toContain('乐器的调');
    expect(page).not.toContain('实战音准测评');
  });
});
