export const PRODUCT_ANALYTICS_ORIGIN = 'https://hh-jianpu.jinyu.cool';
export const PRODUCT_ANALYTICS_BATCH_INTERVAL_MS = 60_000;
export const PRODUCT_ANALYTICS_BATCH_SIZE = 20;
export const PRODUCT_ANALYTICS_QUEUE_LIMIT = 100;
export const PRODUCT_ANALYTICS_EVENT_TTL_MS = 48 * 60 * 60 * 1000;
export const PRODUCT_ANALYTICS_VISIT_TIMEOUT_MS = 30 * 60 * 1000;

export const productAnalyticsText = {
  title: '产品使用统计',
  description: '开启后会按浏览器记录到访和任务结果，帮助改进写谱、播放和识谱体验。曲谱内容、图片和录音不会随产品统计发送。',
  preference: '参与产品使用统计',
  scope: '此设置适用于产品行为统计。网页流量、社区公开练习和个人练习同步各有独立的数据用途。',
  withdrawing: '已停止采集。尚可关联的记录将在撤回请求送达后清理，已汇总的数据会保留。',
  unavailable: '当前环境无法开启产品统计。',
} as const;
