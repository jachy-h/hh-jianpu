import { communityText } from './communityScoresConfig';

export const scoreRouteText = {
  loading: communityText.opening,
  invalidId: 'id 识别失败',
  communityLoadError: communityText.loadError,
  saveError: '曲谱未加载：本地草稿保存失败，请重试。',
  retry: communityText.retry,
  backHome: '返回我的谱子',
} as const;
