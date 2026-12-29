export function problemHeight(requested: number, available: number) {
  return requested < 42 ? 0 : Math.min(Math.max(88, requested), Math.max(0, available - 150), available * 0.65);
}

export interface ProblemPanelState {
  seen: boolean;
  height: number;
}

// 每次进入曲谱只自动展开一次，之后仅响应用户的操作。
export function syncProblems(panel: ProblemPanelState, count: number) {
  const first = !panel.seen && count > 0;
  if (!first) return panel;
  return {
    seen: true,
    height: panel.height || Math.min(202, Math.max(116, 46 + 29 * count)),
  };
}
