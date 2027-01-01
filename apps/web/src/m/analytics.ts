import { toPracticeDateKey } from '../services/practiceDate';
import { loadPreferences } from './preferences';

/** 把 M 站路由相对路径还原为带 `/m` 前缀的统计路径。 */
export function toMAnalyticsPath(pathname: string): string {
  const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (normalized === '/m' || normalized.startsWith('/m/')) return normalized;
  return normalized === '/' ? '/m/' : `/m${normalized}`;
}

/** 读取 M 站本地练习记录中指定自然日（本地日期）的总练习秒数。 */
export function mPracticeSecondsForDay(now = Date.now()): number {
  try {
    const day = toPracticeDateKey(new Date(now));
    return loadPreferences().practiceHistory
      .filter(record => toPracticeDateKey(new Date(record.at)) === day)
      .reduce((sum, record) => sum + Math.max(0, record.seconds), 0);
  } catch {
    return 0;
  }
}
