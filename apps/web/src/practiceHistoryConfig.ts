/** 「我的练习」弹窗：统一练习记录时间线的固定文案。 */
export const PRACTICE_HISTORY_COPY = {
  title: '我的练习',
  subtitleEmpty: '集中查看每首曲谱的练习统计与练习记录',
  keepCountNote: '删除录音不会影响练习次数',
  loadingLabel: '正在读取练习记录',
  emptyTitle: '还没有练习记录',
  emptyDetail: '在编辑器的播放栏点击「播放」或「录音」，练习过程会自动记在这里。',
  listTitle: '练习记录',
  listHint: '录音从早到晚编号，播放跟练模式不占录音序号',
  panelTitle: '练习记录',
  panelAriaLabel: '当前曲谱练习记录',
  panelExpand: '展开练习记录',
  panelCollapse: '折叠练习记录',
  panelRetry: '重试',
  loadErrorTitle: '练习记录没有加载出来',
  playbackTag: '播放跟练模式',
  playbackStatus: '未录音',
  durationUnknown: '时长未记录',
  missingRecordingTag: '录音',
  missingRecordingStatus: '音频不在本机或已删除',
  noScore: '无评分',
  footer: '左侧选择曲谱，右侧查看练习统计与练习记录；录音从早到晚编号，播放跟练模式不占录音序号。录音优先保存在浏览器；选择本地目录后会同步到文件夹里的「录音」子目录。',
  buttonTip: '查看练习统计与练习记录',
} as const;

export const PRACTICE_HISTORY_TEXT = {
  subtitleWithItems: (scoreCount: number, practiceCount: number, recordingCount: number) =>
    `共 ${scoreCount} 首曲谱 · ${practiceCount} 次练习 · ${recordingCount} 条录音`,
  panelCount: (itemCount: number) => `${itemCount} 条`,
  recordingOrderLabel: (orderNo: number) => `第 ${orderNo} 条录音`,
  playbackCountSuffix: (playbackCount: number) => `（其中播放跟练模式 ${playbackCount} 遍）`,
  durationPrefix: '累计练习',
  deletedScoreSummary: (itemCount: number, recordingCount: number) =>
    `${itemCount} 条记录${recordingCount > 0 ? ` · ${recordingCount} 条录音` : ''} · 曲谱已删除，记录仍在本地`,
} as const;
