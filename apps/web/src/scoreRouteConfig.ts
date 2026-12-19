import { communityText } from './communityScoresConfig';

export const scoreRouteText = {
  loading: communityText.opening,
  invalidId: 'id 识别失败',
  communityGone: '这首社区曲谱已不存在或已撤下，看看其他社区曲谱吧。',
  communityLoadError: communityText.loadError,
  saveError: '曲谱未加载：本地草稿保存失败，请重试。',
  retry: communityText.retry,
  downloadDraft: '下载谱文',
  backHome: '返回我的谱子',
} as const;
