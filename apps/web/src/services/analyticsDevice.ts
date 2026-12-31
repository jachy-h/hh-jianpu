export type AnalyticsDevice = 'mobile' | 'desktop' | 'tablet';

/** 站点与产品统计共用的设备分类，避免同名维度出现两套枚举。 */
export function detectAnalyticsDevice(userAgent: string): AnalyticsDevice {
  if (/iPad|Tablet|PlayBook|Silk/i.test(userAgent)) return 'tablet';
  if (/Android/i.test(userAgent) && !/Mobile/i.test(userAgent)) return 'tablet';
  if (/Mobi|iPhone|iPod|Android/i.test(userAgent)) return 'mobile';
  return 'desktop';
}
