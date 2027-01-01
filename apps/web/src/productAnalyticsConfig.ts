export const PRODUCT_ANALYTICS_ORIGIN = 'https://hh-jianpu.jinyu.cool';
export const PRODUCT_ANALYTICS_BATCH_INTERVAL_MS = 60_000;
export const PRODUCT_ANALYTICS_BATCH_SIZE = 20;
export const PRODUCT_ANALYTICS_QUEUE_LIMIT = 100;
export const PRODUCT_ANALYTICS_EVENT_TTL_MS = 48 * 60 * 60 * 1000;
export const PRODUCT_ANALYTICS_VISIT_TIMEOUT_MS = 30 * 60 * 1000;

export const productAnalyticsText = {
  title: '产品使用统计',
  description: '本工具默认参与产品使用统计，按浏览器匿名记录到访和任务结果，帮助改进写谱、播放和识谱体验。统计仅包含随机浏览器标识、入口与来源类别、任务结果、IP 归属地的国家/地区、省/州和城市等分类信息，不保存原始 IP，不涉及用户隐私；曲谱内容、图片和录音不会随产品统计发送。',
  scope: '此统计适用于产品行为分析。网页流量、社区公开练习和个人练习同步各有独立的数据用途。',
} as const;
