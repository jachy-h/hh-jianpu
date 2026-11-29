/** 隐藏的镜头调试入口：在成绩区块上连续点击的次数。 */
export const CAMERA_DEBUG_TAP_COUNT = 5;

/** 连续点击的有效时间窗口。 */
export const CAMERA_DEBUG_TAP_WINDOW_MS = 5000;

export const CAMERA_DEBUG_RULE_TEXT =
  `[三维微缩世界] 镜头调试默认隐藏：暂停后在「已练习 / 历史练习」区块 `
  + `${CAMERA_DEBUG_TAP_WINDOW_MS / 1000} 秒内连续点击 ${CAMERA_DEBUG_TAP_COUNT} 次即可显示。`;

export interface CameraDebugTapResult {
  readonly timestamps: number[];
  readonly triggered: boolean;
}

/**
 * 记录一次隐藏点击。
 *
 * 只保留时间窗口内的点击；达到次数后清空记录并返回 triggered。
 * 纯函数，方便测试和避免定时器。
 */
export const registerCameraDebugTap = (
  timestamps: readonly number[],
  now: number,
): CameraDebugTapResult => {
  const recent = timestamps.filter(
    (timestamp) => now - timestamp <= CAMERA_DEBUG_TAP_WINDOW_MS,
  );
  if (recent.length + 1 >= CAMERA_DEBUG_TAP_COUNT) {
    return { timestamps: [], triggered: true };
  }
  return { timestamps: [...recent, now], triggered: false };
};
