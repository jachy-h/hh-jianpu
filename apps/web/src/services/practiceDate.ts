/** 练习日期键：按本地时区格式化，避免 UTC 偏移导致跨天。 */

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** 用本地时区把日期格式化成热力图键。 */
export function toPracticeDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}
