export const chartColors = {
  mint: '#34d399',
  violet: '#818cf8',
  violetSoft: '#a5b4fc',
  amber: '#f59e0b',
  cyan: '#38bdf8',
  muted: '#94a3b8',
  grid: 'rgba(148, 163, 184, 0.16)',
  text: '#cbd5e1',
  textSoft: '#94a3b8',
} as const;

export const darkTooltip = {
  backgroundColor: 'rgba(15, 23, 42, 0.96)',
  borderColor: '#334155',
  borderWidth: 1,
  textStyle: { color: '#f8fafc', fontSize: 12 },
  confine: true,
} as const;

export const axisLabel = { color: chartColors.textSoft, fontSize: 11 } as const;
export const axisLine = { lineStyle: { color: chartColors.grid } } as const;
export const splitLine = { lineStyle: { color: chartColors.grid } } as const;
