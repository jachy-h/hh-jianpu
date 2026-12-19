import { describe, expect, it, vi } from 'vitest';
import { parse } from '@hh-jianpu/core';
import { DEFAULT_RECORDING_RESULT, loadRecordingResultDefaults, saveRecordingResultDefaults } from '../components/Player/recordingResultDefaults';
import { loadResultStyle, saveResultStyle } from '../components/Player/recordingResultPreference';
import {
  DEFAULT_POSTCARD_GEOMETRY, getArtworkPlacement, getPostcardGeometry,
  MOONLIT_HEIGHT, MOONLIT_WIDTH, POSTCARD_EXPORT_SCALE, POSTCARD_PREVIEW_MAX_WIDTH,
} from '../components/Player/result-templates/postcardGeometry';
import { createPostcardScore } from '../components/Player/result-templates/postcardScore';
import { DEFAULT_RESULT_LAB_CONFIG, serializeResultLabConfig } from '../features/recording-result-lab/config';

describe('结算展示 Lab', () => {
  it('直接使用正式结算的默认画幅、分栏、预览上限和导出尺寸', () => {
    const geometry = getPostcardGeometry(DEFAULT_RESULT_LAB_CONFIG);
    expect(geometry).toEqual(DEFAULT_POSTCARD_GEOMETRY);
    expect(POSTCARD_PREVIEW_MAX_WIDTH * geometry.height / geometry.width).toBe(480);
    expect(geometry.poster).toEqual({ x: 0, y: 0, width: 432, height: 576 });
    expect(getArtworkPlacement(MOONLIT_WIDTH, MOONLIT_HEIGHT, geometry.poster.width, geometry.poster.height, 'contain'))
      .toEqual(geometry.poster);
    expect([geometry.width * POSTCARD_EXPORT_SCALE, geometry.height * POSTCARD_EXPORT_SCALE]).toEqual([3240, 1728]);
  });

  it('保存三种谱面参数及默认乐器，同时尊重已选的海报样式', () => {
    const entries = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
    });
    try {
      expect(loadRecordingResultDefaults()).toEqual(DEFAULT_RECORDING_RESULT);
      const defaults = { instrument: 'harmonica', columns: 2, noteSize: 24, margin: 52 } as const;
      expect(saveRecordingResultDefaults(defaults)).toBe(true);
      expect(loadRecordingResultDefaults()).toEqual(defaults);
      expect(loadResultStyle()).toBe('harmonica-postcard');
      saveResultStyle('harmonica');
      expect(loadResultStyle()).toBe('harmonica');
      saveResultStyle('xiao-postcard');
      expect(loadResultStyle()).toBe('xiao-postcard');
      expect(loadRecordingResultDefaults()).toEqual(defaults);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('无效的本机配置逐项回退到出厂默认', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => JSON.stringify({ columns: 0, noteSize: 24, margin: 350, instrument: 'flute' }),
    });
    try {
      expect(loadRecordingResultDefaults()).toEqual({ ...DEFAULT_RECORDING_RESULT, noteSize: 24 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('正确计算换边、上下拼接及单图的区域', () => {
    const right = getPostcardGeometry({ layout: 'right', aspect: '15:8', posterShare: 40 });
    expect(right.poster).toEqual({ x: 648, y: 0, width: 432, height: 576 });
    expect(right.paper).toEqual({ x: 0, y: 0, width: 648, height: 576 });
    const stacked = getPostcardGeometry({ layout: 'stacked', aspect: '3:4', posterShare: 40 });
    expect(stacked.poster).toEqual({ x: 0, y: 0, width: 1080, height: 576 });
    expect(stacked.paper).toEqual({ x: 0, y: 576, width: 1080, height: 864 });
    expect(getPostcardGeometry({ layout: 'poster', aspect: '3:2', posterShare: 40 })).toMatchObject({ width: 360, height: 480, paper: null });
  });

  it('图片适配始终保留宽高比，配置只复制本地图片名', () => {
    expect(getArtworkPlacement(600, 300, 360, 480, 'contain')).toEqual({ x: 0, y: 150, width: 360, height: 180 });
    expect(getArtworkPlacement(600, 300, 360, 480, 'cover')).toEqual({ x: -300, y: 0, width: 960, height: 480 });
    const config = {
      ...DEFAULT_RESULT_LAB_CONFIG,
      firstMeasure: 2,
      posterArtwork: 'custom' as const,
      posterFile: { name: 'photo.png', source: 'data:image/png;base64,LOCAL' },
    };
    const serialized = serializeResultLabConfig(config);
    expect(JSON.parse(serialized)).toMatchObject({ posterFile: 'photo.png', firstMeasure: 3 });
    expect(serialized).not.toContain('base64');
  });

  it('将实验谱面参数应用到实际选段', () => {
    const score = parse(DEFAULT_RESULT_LAB_CONFIG.source).score;
    if (!score) throw new Error('内置谱面解析失败');
    const { paper } = getPostcardGeometry({ layout: 'right', aspect: '4:3', posterShare: 55 });
    const result = createPostcardScore(score, undefined, true, 2, { paper, columns: 2, noteSize: 25, showLyrics: false, margin: 52 });
    expect(result?.start).toBe(2);
    expect(result?.settings).toMatchObject({ paper, noteSize: 25, margin: 52 });
    expect(result?.layout.lines.every(line => line.measures.length <= 2 && line.measures.every(measure => !measure.lyrics?.length))).toBe(true);
  });
});
