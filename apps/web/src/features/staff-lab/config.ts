import { getLibraryScore } from '@hh-jianpu/score-library';

export const STAFF_LAB_PATH = '/labs/staff';
export const STAFF_LAB_TITLE = '五线谱';
export const STAFF_LAB_DESCRIPTION = '把单声部简谱显示为五线谱，试听旋律并对照音级。';

export const STAFF_SAMPLES = [
  getLibraryScore('examples', 'l_mxpsrp0s4c7f'),
  getLibraryScore('examples', 'l_mxpsrp0s58bg'),
  getLibraryScore('examples', 'l_mxpsrp0u4n19'),
  getLibraryScore('examples', 'l_mxpsrp0uow3a'),
  getLibraryScore('bamboo', 'l_mxpsrp0rp9fv'),
].filter(sample => sample !== undefined);

export const STAFF_LAB_COPY = {
  custom: '自定义简谱',
  sourceLabel: '简谱文本',
  sourcePlaceholder: '例如 Q 1 1 5 5 | 6 6 5 - |',
  compare: '简谱数字',
  layout: '排版',
  natural: '自然',
  time: '时值',
  constraints: '支持单声部高音谱表。对照模式显示音级、变音和八度提示。',
  playing: '正在播放',
  paused: '已暂停',
  preparing: '正在准备音频…',
  audioError: '试听失败，请重试。',
  drawingError: '无法绘制这份曲谱。请检查谱文，或切换到内置曲谱。',
};
