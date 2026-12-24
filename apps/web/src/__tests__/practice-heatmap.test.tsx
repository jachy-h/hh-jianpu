import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import PracticeHeatmap from '../components/MyScores/PracticeHeatmap';
import {
  formatPracticeHeatmapDaySummary,
  practiceHeatmapText,
} from '../practicePanelConfig';
import { TestDirectory } from './test-directory';
import { TestStorage } from './test-storage';
import {
  buildPracticeHeatmap,
  clearPracticeLog,
  createPracticeLogDownloadFileName,
  loadPracticeLog,
  mergePracticeLogs,
  practiceLevelForCount,
  recordPracticeDay,
  scanPracticeLogFromFileSystem,
  serializePracticeLogFile,
  syncPracticeLogToFileSystem,
  toPracticeDateKey,
} from '../services/practiceLog';

const directoryMock = vi.hoisted(() => ({ handle: null as unknown }));
vi.mock('../services/storageLocation', () => ({
  getActiveDirectoryHandle: vi.fn(async () => directoryMock.handle),
  getStorageLocation: vi.fn(async () => ({ type: 'localStorage' })),
}));

describe('practiceLog', () => {
  it('用本地时区生成日期键', () => {
    expect(toPracticeDateKey(new Date(2026, 11, 8, 23, 30))).toBe('2026-12-08');
    expect(toPracticeDateKey(new Date(2026, 0, 1, 0, 5))).toBe('2026-01-01');
  });

  it('生成 53 周、固定周一到周日的网格，并标记未来的天', () => {
    const data = buildPracticeHeatmap({}, new Date(2026, 11, 8, 12));
    expect(data.weeks).toHaveLength(53);
    expect(data.weeks.every((week) => week.days.length === 7)).toBe(true);
    expect(data.weeks[0].days[0].dateKey).toBe('2025-12-08');

    const currentWeek = data.weeks[52];
    expect(currentWeek.days[0].dateKey).toBe('2026-12-07');
    expect(currentWeek.days[1].dateKey).toBe('2026-12-08');
    expect(currentWeek.days[1].isToday).toBe(true);
    expect(currentWeek.days[2].isFuture).toBe(true);
    expect(currentWeek.days[2].count).toBe(0);
  });

  it('统计近一年总次数、练习天数和连续天数，忽略窗口外与未来数据', () => {
    const data = buildPracticeHeatmap({
      '2026-12-06': 1,
      '2026-12-07': 2,
      '2026-12-08': 1,
      '2025-12-08': 1,
      '2025-12-07': 9,
      '2026-12-20': 9,
    }, new Date(2026, 11, 8, 12));

    expect(data.totalCount).toBe(5);
    expect(data.activeDays).toBe(4);
    expect(data.currentStreak).toBe(3);
    expect(data.maxCount).toBe(2);
    expect(data.weeks[0].days[0].level).toBe(1);
    expect(data.weeks[52].days[0].level).toBe(2);
  });

  it('今天还没练习时，连续天数从昨天算起', () => {
    const data = buildPracticeHeatmap({ '2026-12-07': 1 }, new Date(2026, 11, 8, 12));
    expect(data.currentStreak).toBe(1);
  });

  it('按日期附加每日练习时长，未来与无效时长按 0 处理', () => {
    const data = buildPracticeHeatmap({
      '2026-12-07': 2,
      '2026-12-08': 1,
    }, new Date(2026, 11, 8, 12), {
      '2026-12-07': 95.4,
      '2026-12-08': -5,
      '2026-12-09': 30,
    });
    const days = data.weeks.flatMap(week => week.days);
    expect(days.find(day => day.dateKey === '2026-12-07')?.durationSec).toBe(95);
    expect(days.find(day => day.dateKey === '2026-12-08')?.durationSec).toBe(0);
    expect(days.find(day => day.dateKey === '2026-12-09')).toMatchObject({ isFuture: true, durationSec: 0 });
    expect(days.find(day => day.dateKey === '2026-12-06')?.durationSec).toBe(0);
  });

  it('生成个人热力图悬停摘要：日期、练习次数与时长', () => {
    const reference = new Date(2026, 11, 8, 12);
    expect(formatPracticeHeatmapDaySummary({
      date: new Date(2026, 11, 8), isToday: true, count: 2, durationSec: 95,
    }, reference)).toBe('今天\u3000练习 2 遍 · 1 分钟 35 秒');
    expect(formatPracticeHeatmapDaySummary({
      date: new Date(2025, 11, 7), isToday: false, count: 1,
    }, reference)).toBe(`2025年12月7日\u3000练习 1 遍 · ${practiceHeatmapText.durationUnrecorded}`);
    expect(formatPracticeHeatmapDaySummary({
      date: new Date(2026, 11, 7), isToday: false, count: 0, durationSec: 30,
    }, reference)).toBe(`12月7日\u3000${practiceHeatmapText.noPractice}`);
  });

  it('按当天次数相对分档，次数很少时不直接给最深色', () => {
    expect(practiceLevelForCount(0, 10)).toBe(0);
    expect(practiceLevelForCount(1, 1)).toBe(1);
    expect(practiceLevelForCount(4, 100)).toBe(1);
    expect(practiceLevelForCount(50, 100)).toBe(2);
    expect(practiceLevelForCount(75, 100)).toBe(3);
    expect(practiceLevelForCount(100, 100)).toBe(4);
  });

  it('同一天多次练习累计计数，并能整体清除', () => {
    const storage = new TestStorage();
    vi.stubGlobal('localStorage', storage);
    try {
      const practicedAt = new Date(2026, 11, 8, 10, 30).getTime();
      recordPracticeDay(practicedAt);
      expect(recordPracticeDay(practicedAt)['2026-12-08']).toBe(2);
      expect(loadPracticeLog()['2026-12-08']).toBe(2);

      recordPracticeDay(new Date(2026, 11, 9, 9, 0).getTime());
      expect(loadPracticeLog()['2026-12-09']).toBe(1);

      clearPracticeLog();
      expect(loadPracticeLog()).toEqual({});
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('下载内容与目录镜像格式一致，文件名带时间戳', () => {
    const text = serializePracticeLogFile({ '2026-12-08': 2, '2026-12-09': 1 });
    expect(JSON.parse(text)).toEqual({
      format: 'hh-jianpu-practice-log',
      version: 1,
      days: { '2026-12-08': 2, '2026-12-09': 1 },
    });
    expect(createPracticeLogDownloadFileName(new Date(2026, 11, 9, 8, 5, 3)))
      .toBe('hh-jianpu-practice-log-20261209-080503.json');
  });

  it('合并记录时同一天取较大值，重复扫描不会累加', () => {
    expect(mergePracticeLogs(
      { '2026-12-08': 2, '2026-12-09': 1 },
      { '2026-12-08': 5, '2026-12-10': 3 },
    )).toEqual({ '2026-12-08': 5, '2026-12-09': 1, '2026-12-10': 3 });
  });

  it('选择目录后镜像每日记录，并与目录已有记录取并集', async () => {
    const storage = new TestStorage();
    const directory = new TestDirectory();
    directoryMock.handle = directory;
    vi.stubGlobal('localStorage', storage);
    try {
      recordPracticeDay(new Date(2026, 11, 8, 10, 0).getTime());
      await syncPracticeLogToFileSystem();
      const fileName = 'hh-jianpu-practice-log.json';
      expect(directory.files.get(fileName)).toContain('"2026-12-08": 1');

      directory.files.set(fileName, JSON.stringify({
        format: 'hh-jianpu-practice-log',
        version: 1,
        days: { '2026-12-08': 5, '2026-12-09': 2 },
      }));
      const merged = await scanPracticeLogFromFileSystem();
      expect(merged).toEqual({ '2026-12-08': 5, '2026-12-09': 2 });
      expect(loadPracticeLog()).toEqual(merged);
      // 合并结果补写回目录，浏览器与目录保持收敛。
      expect(JSON.parse(directory.files.get(fileName) ?? '{}').days).toEqual(merged);
    } finally {
      directoryMock.handle = null;
      vi.unstubAllGlobals();
    }
  });
});

describe('PracticeHeatmap', () => {
  it('渲染 53 × 7 个格子并输出无障碍摘要', () => {
    const data = buildPracticeHeatmap({
      '2026-12-07': 2,
      '2026-12-08': 1,
    }, new Date(2026, 11, 8, 12));
    const html = renderToStaticMarkup(<PracticeHeatmap data={data} />);
    expect(html.match(/practice-heatmap-cell/g)).toHaveLength(53 * 7);
    expect(html).toContain('aria-label="过去一年练习热力图：共练习 3 遍，坚持 2 天"');
    expect(html).toContain('过去一年练习 3 遍 · 坚持 2 天');
    expect(html).toContain('连续 2 天');
  });

  it('没有记录时给出引导文案', () => {
    const data = buildPracticeHeatmap({}, new Date(2026, 11, 8, 12));
    const html = renderToStaticMarkup(<PracticeHeatmap data={data} />);
    expect(html).toContain('播放或录音后，这里会点亮');
    expect(html).toContain('aria-label="过去一年暂无练习记录"');
  });

  it('右下角提供下载按钮，并说明包含与不包含的内容', () => {
    const data = buildPracticeHeatmap({ '2026-12-08': 1 }, new Date(2026, 11, 8, 12));
    const html = renderToStaticMarkup(<PracticeHeatmap data={data} />);
    expect(html).toContain('下载练习记录');
    expect(html).not.toContain('仅含每日练习日期与次数，不含曲谱、录音与曲目');
    expect(html).toContain('aria-label="下载练习记录 JSON，仅含每个练习日期和当天练习遍数，不含曲谱、录音和练习曲目"');
  });

  it('按年份标记跨年的热力图，且不依赖横向滚动容器', () => {
    const data = buildPracticeHeatmap({}, new Date(2026, 11, 8, 12));
    const html = renderToStaticMarkup(<PracticeHeatmap data={data} />);
    expect(html).toContain('>2025<');
    expect(html).toContain('>2026<');
    expect(html).not.toContain('overflow-x-auto');
  });
});
