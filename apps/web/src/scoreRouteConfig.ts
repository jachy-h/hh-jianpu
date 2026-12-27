import { communityText } from './communityScoresConfig';

export const scoreRouteText = {
  loading: communityText.opening,
  invalidId: 'id 识别失败',
  communityGone: '这首社区曲谱已不存在或已撤下，看看其他社区曲谱吧。',
  communityLoadError: communityText.loadError,
  communityUpdated: (version: number) => `已同步到社区第 ${version} 版`,
  communityRemoved: '原社区曲谱已撤下，本地副本仍可继续使用。',
  saveError: '曲谱未加载：本地草稿保存失败，请重试。',
  retry: communityText.retry,
  downloadDraft: '下载谱文',
  backHome: '返回我的谱子',
} as const;
