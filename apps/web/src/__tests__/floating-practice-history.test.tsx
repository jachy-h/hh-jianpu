import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../components/ui/Tooltip', () => ({
  default: ({ content, children }: { content: React.ReactNode; children: React.ReactElement }) =>
    React.cloneElement(children as React.ReactElement<Record<string, unknown>>, {
      'data-tooltip': typeof content === 'string' ? content : '',
    }),
}));

const historyState = vi.hoisted(() => ({
  value: null as null | Record<string, unknown>,
}));

vi.mock('../components/MyRecordings/usePracticeHistory', () => ({
  usePracticeHistory: () => historyState.value,
}));

vi.mock('../store/useStore', () => ({
  useStore: (selector: (state: { myScores: unknown[] }) => unknown) => selector({ myScores: [] }),
}));

import PracticeScoreHistoryView, {
  VISIBLE_PRACTICE_ITEMS_PER_SCORE,
} from '../components/MyRecordings/PracticeScoreHistoryView';
import FloatingPracticeHistory from '../components/MyRecordings/FloatingPracticeHistory';
import type {
  PracticeHistoryRecordingEntry,
  PracticeHistoryTimelineItem,
} from '../components/MyRecordings/usePracticeHistory';

const entry = (id: string, createdAt: number): PracticeHistoryRecordingEntry => ({
  id,
  scoreId: 'score-a',
  storageScoreId: 'score-a',
  url: `blob:${id}`,
  durationSec: 30,
  createdAt,
  pitchTrack: [],
});

const recordingItem = (id: string, orderNo: number, createdAt: number): PracticeHistoryTimelineItem => ({
  kind: 'recording',
  key: `recording:${id}`,
  scoreId: 'score-a',
  at: createdAt,
  durationSec: 30,
  recording: entry(id, createdAt),
  rating: null,
  orderNo,
});

const playbackItem = (id: string, at: number): PracticeHistoryTimelineItem => ({
  kind: 'playback',
  key: `session:${id}`,
  scoreId: 'score-a',
  at,
  durationSec: 45,
  sessionId: id,
});

const emptyHistory = (overrides: Record<string, unknown> = {}) => ({
  entries: [],
  practiceSnapshot: { sessions: [], baselines: {}, deleted: {} },
  loading: false,
  error: null,
  reload: async () => undefined,
  groups: [],
  scoreTitles: new Map<string, string>(),
  ratings: new Map(),
  timelineSummary: { totalCount: 0, playbackCount: 0, recordingCount: 0, missingRecordingCount: 0, durationSec: 0 },
  playingId: null,
  currentSec: 0,
  togglePlay: () => undefined,
  audioRef: { current: null },
  handleAudioPlay: () => undefined,
  handleAudioTimeUpdate: () => undefined,
  handleAudioEnded: () => undefined,
  pendingDelete: null,
  deleteScoreChecked: false,
  setDeleteScoreChecked: () => undefined,
  deletingId: null,
  requestDelete: () => undefined,
  cancelDelete: () => undefined,
  confirmDelete: async () => undefined,
  ...overrides,
});

const noop = () => undefined;

describe('当前曲谱练习记录视图', () => {
  const items: readonly PracticeHistoryTimelineItem[] = [
    recordingItem('r4', 4, 4000),
    recordingItem('r3', 3, 3000),
    recordingItem('r2', 2, 2000),
    playbackItem('s1', 1000),
  ];

  it('默认展示最新 3 条并提供查看更多，展开后显示收起', () => {
    const baseProps = {
      scoreId: 'score-a',
      scoreTitle: '小星星',
      scoreExists: true,
      items,
      practice: { practiceCount: 4, lastPracticedAt: 4000 },
      playingId: null,
      currentSec: 0,
      onTogglePlay: noop,
      onRequestDelete: noop,
      onOpenScore: noop,
    };
    const collapsed = renderToStaticMarkup(
      <PracticeScoreHistoryView {...baseProps} expanded={false} onToggleExpanded={noop} showTitle />,
    );
    expect(collapsed).toContain('《小星星》');
    expect(collapsed).toContain('练习 4 遍');
    expect(collapsed).toContain('练习次数');
    expect(collapsed).toContain('评分趋势');
    expect(collapsed.match(/<li/g)).toHaveLength(VISIBLE_PRACTICE_ITEMS_PER_SCORE);
    expect(collapsed).toContain('查看更多（还有 1 条）');
    expect(collapsed).toContain('回到曲谱');

    const expanded = renderToStaticMarkup(
      <PracticeScoreHistoryView {...baseProps} expanded onToggleExpanded={noop} showTitle />,
    );
    expect(expanded.match(/<li/g)).toHaveLength(items.length);
    expect(expanded).toContain('收起');
  });

  it('悬浮面板简洁模式不显示曲谱标题与回到曲谱链接', () => {
    const html = renderToStaticMarkup(
      <PracticeScoreHistoryView
        scoreId="score-a"
        scoreTitle="小星星"
        scoreExists
        items={items.slice(0, 1)}
        practice={{ practiceCount: 1, lastPracticedAt: 4000 }}
        expanded={false}
        onToggleExpanded={noop}
        playingId={null}
        currentSec={0}
        onTogglePlay={noop}
        onRequestDelete={noop}
        showTitle={false}
        compact
      />,
    );
    expect(html).not.toContain('回到曲谱');
    expect(html).toContain('练习 1 遍');
    expect(html).toContain('练习记录');
  });
});

describe('播放页悬浮当前曲谱练习记录', () => {
  it('默认展开并显示空状态；加载完成后显示当前曲谱记录计数', () => {
    historyState.value = emptyHistory();
    const empty = renderToStaticMarkup(<FloatingPracticeHistory scoreId="score-a" />);
    expect(empty).toContain('aria-label="当前曲谱练习记录"');
    expect(empty).toContain('>练习记录<');
    expect(empty).toContain('aria-expanded="true"');
    expect(empty).toContain('floating-practice-history-body');
    expect(empty).toContain('还没有练习记录');

    historyState.value = emptyHistory({
      groups: [{
        scoreId: 'score-a',
        scoreTitle: '小星星',
        items: [playbackItem('s1', 1000)],
        latestAt: 1000,
      }],
      scoreTitles: new Map([['score-a', '小星星']]),
      timelineSummary: { totalCount: 1, playbackCount: 1, recordingCount: 0, missingRecordingCount: 0, durationSec: 45 },
    });
    const filled = renderToStaticMarkup(<FloatingPracticeHistory scoreId="score-a" />);
    expect(filled).toContain('1 条');
    expect(filled).toContain('播放跟练模式');
  });

  it('本机保存折叠状态时只渲染紧凑标题栏', () => {
    historyState.value = emptyHistory();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => '1',
        setItem: () => undefined,
      },
    });
    try {
      const html = renderToStaticMarkup(<FloatingPracticeHistory scoreId="score-a" />);
      expect(html).toContain('aria-expanded="false"');
      expect(html).toContain('data-collapsed="true"');
      expect(html).not.toContain('id="floating-practice-history-body"');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
