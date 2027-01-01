/** 删除录音确认浮层与行内确认共用的文案。 */
export const RECORDING_DELETE_COPY = {
  prompt: '删除这条录音？',
  description: '录音删除后无法恢复，练习次数会保留。',
  deleteScoreLabel: '同时删除分数',
  confirm: '删除录音',
  deleting: '删除中…',
} as const;
