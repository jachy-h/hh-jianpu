import { getDefaultScoreSource, getLibraryScore } from '@hh-jianpu/score-library';
import { DEFAULT_RECORDING_RESULT } from '../../components/Player/recordingResultDefaults';
import type { ResultInstrument } from '../../components/Player/recordingResultPreference';
import { XIAO_ARTWORKS } from '../../components/Player/result-templates/xiaoArtworks';
import { DEFAULT_POSTCARD_OPTIONS, type ArtworkFit, type PostcardAspect, type PostcardLayout } from '../../components/Player/result-templates/postcardGeometry';
import { DEFAULT_POSTCARD_SCORE_OPTIONS } from '../../components/Player/result-templates/postcardScore';
import type { RecordingResultTemplateProps } from '../../components/Player/result-templates/types';

export const RESULT_LAB_PATH = '/labs/recording-result';
export const RESULT_LAB_TITLE = '结算展示';
export const RESULT_LAB_DESCRIPTION = '试排练习明信片，调整布局、插画和谱面，并下载实际效果。';

const defaultSampleSource = getDefaultScoreSource();

export const SCORE_SAMPLES = {
  short: { label: '小星星 · 短曲', source: defaultSampleSource },
  dense: { label: '沧海一声笑 · 密集谱', source: getLibraryScore('examples', 'l_mxpsrp0u4n19')?.source ?? defaultSampleSource },
  duet: { label: '上下双声部', source: getLibraryScore('examples', 'l_mxpsrp0ssfs7')?.source ?? defaultSampleSource },
};

export const LAYOUT_LABELS: Record<PostcardLayout, string> = {
  left: '成绩在左',
  right: '成绩在右',
  stacked: '上下拼接',
  poster: '单张成绩图',
};

export const ASPECT_LABELS: Record<PostcardAspect, string> = {
  '3:2': '3:2 明信片',
  '4:3': '4:3 横幅',
  '15:8': '15:8 原设计',
  '3:4': '3:4 竖版',
};

export const ARTWORK_LABELS: Readonly<Record<string, string>> = {
  instrument: '跟随乐器',
  harmonica: '月下口琴',
  ...Object.fromEntries(XIAO_ARTWORKS.map(artwork => [artwork.id, `箫 · ${artwork.label}`])),
  custom: '本地图片',
};

export type ArtworkKey = 'instrument' | 'harmonica' | 'custom' | `xiao-${string}`;
type SampleKey = keyof typeof SCORE_SAMPLES | 'custom';

export interface LocalArtwork {
  readonly name: string;
  readonly source: string;
}

export interface ResultLabConfig {
  readonly layout: PostcardLayout;
  readonly aspect: PostcardAspect;
  readonly posterShare: number;
  readonly instrument: ResultInstrument;
  readonly posterArtwork: ArtworkKey;
  readonly stampArtwork: ArtworkKey;
  readonly posterFile?: LocalArtwork;
  readonly stampFile?: LocalArtwork;
  readonly artFit: ArtworkFit;
  readonly sample: SampleKey;
  readonly source: string;
  readonly firstMeasure?: number;
  readonly columns: number;
  readonly noteSize: number;
  readonly margin: number;
  readonly showLyrics: boolean;
}

export const DEFAULT_RESULT_LAB_CONFIG: ResultLabConfig = {
  ...DEFAULT_POSTCARD_OPTIONS,
  ...DEFAULT_POSTCARD_SCORE_OPTIONS,
  instrument: DEFAULT_RECORDING_RESULT.instrument,
  posterArtwork: 'instrument',
  stampArtwork: 'instrument',
  artFit: 'cover',
  sample: 'short',
  source: SCORE_SAMPLES.short.source,
};

export const EXAMPLE_RESULT: Omit<RecordingResultTemplateProps, 'title'> = {
  createdAt: new Date(2026, 11, 15).getTime(),
  score: {
    total: 92, pitchScore: 92, completeness: 1, grade: 'great', headline: 'GREAT', gradeLabel: '很棒', message: '练习示例',
    excellentPercent: 79, goodPercent: 16, wrongPercent: 5,
    excellentCount: 79, goodCount: 16, wrongCount: 5, evaluatedCount: 100,
    practicedNoteCount: 42, totalNoteCount: 42,
  },
  points: [68, 73, 70, 81, 78, 84, 83, 89, 86, 92].map((total, index) => {
    const pitchScore = index === 2 ? 100 : Math.min(100, total + 6);
    const completeness = index === 2 ? 0.7 : total / pitchScore;
    return { id: String(index), total, pitchScore, completeness, partial: index === 2 };
  }),
  quote: ['同一小节，每次都不同。', 'No bar is ever played twice.'],
};

export const LAB_COPY = {
  draft: '实验配置',
  baseline: '正式默认',
  saved: '暂存配置',
  preview: '导出预览',
  pending: '正在渲染预览…',
  empty: '当前尺寸排不下起始小节。可尝试更宽的谱面、调整字号或换一个小节。',
  invalid: '请先修正简谱，或切换到内置曲谱。',
  renderError: '预览生成失败。请重试，或更换图片。',
  fileError: '无法读取这张图片。请选择浏览器支持的图片。',
  copied: '已复制配置',
  copyFailed: '可在下方手动复制配置。',
  download: '下载 PNG',
  ratioHelp: '单张成绩图沿用 3:4。上下拼接时，分栏滑杆调整上下高度。',
  scoreSample: '曲谱样本',
  scoreSource: '简谱源码',
  local: '选择本地图片',
  reset: '恢复默认',
  saveDefaults: '保存为本机默认',
  saveDefaultsHint: '保存乐器与三个谱面参数，结算页的「调整」会共用这份默认。其他试排设置保留在 Lab。',
  defaultsSaved: '已保存本机默认，练习结算和下次打开都会沿用。',
  defaultsSaveFailed: '本机默认保存失败，请检查浏览器的存储设置。',
  save: '暂存这版',
  copy: '复制配置',
};

export function serializeResultLabConfig(config: ResultLabConfig) {
  const { posterFile, stampFile, ...settings } = config;
  return JSON.stringify({
    ...settings,
    posterFile: posterFile?.name,
    stampFile: stampFile?.name,
    firstMeasure: config.firstMeasure === undefined ? undefined : config.firstMeasure + 1,
  }, null, 2);
}
