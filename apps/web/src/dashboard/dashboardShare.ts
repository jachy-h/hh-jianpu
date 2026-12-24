/** 分组占比格式化：占总量百分比，1 位小数；非零但不足 0.1% 显示 <0.1%。 */
export function formatSharePercent(part: number, total: number): string {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0 || part < 0) return '—';
  if (part === 0) return '0.0%';
  const share = (100 * part) / total;
  if (share < 0.05) return '<0.1%';
  return `${share.toFixed(1)}%`;
}
