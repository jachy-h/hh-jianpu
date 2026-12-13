/**
 * 「我的录音」列表的展示层派生数据。
 *
 * 录音只存 id / scoreId / createdAt，不记录「第几条」。同一曲谱练习多遍时，
 * 用录制时间在当前录音集合内的先后顺序推算序号，避免改动存储格式。
 */

export interface RecordingOrderSource {
  readonly id: string;
  readonly scoreId: string;
  readonly createdAt: number;
}

/**
 * 计算每条录音在其曲谱内的序号（从 1 开始）。
 * 按 `createdAt` 升序排列，时间相同时用 id 兜底，保证多次渲染编号稳定。
 */
export function buildRecordingOrdinals(
  records: readonly RecordingOrderSource[],
): Map<string, number> {
  const byScore = new Map<string, RecordingOrderSource[]>();
  for (const record of records) {
    const list = byScore.get(record.scoreId);
    if (list) list.push(record);
    else byScore.set(record.scoreId, [record]);
  }

  const ordinals = new Map<string, number>();
  for (const list of byScore.values()) {
    list.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    list.forEach((record, index) => ordinals.set(record.id, index + 1));
  }
  return ordinals;
}
