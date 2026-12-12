// 识谱进度事件：宿主（Web / 桌面 / 评测）可据此显示阶段、进度条和剩余时间。
// 只描述"做到哪一步"，不携带图片内容或识别结果。
export type OmrStage =
  | 'decode'
  | 'geometry'
  | 'screening'
  | 'recognize'
  | 'verify'
  | 'assemble';

export interface OmrProgress {
  /** 当前主阶段。 */
  readonly stage: OmrStage;
  /** 总体进度，0–1，单调不减。 */
  readonly fraction: number;
  /** 面向用户的中文阶段说明。 */
  readonly label: string;
}

export type OmrProgressListener = (progress: OmrProgress) => void;

export type OmrProgressReporter = (stage: OmrStage, fraction: number, label: string) => void;

/** 把各调用点压成单调不减的总体进度；没有监听者时零开销。 */
export function createProgressReporter(onProgress?: OmrProgressListener): OmrProgressReporter {
  let last = -1;
  return (stage, fraction, label) => {
    if (!onProgress) return;
    const next = Math.min(1, Math.max(0, fraction));
    if (next <= last) return;
    last = next;
    onProgress({ stage, fraction: next, label });
  };
}
