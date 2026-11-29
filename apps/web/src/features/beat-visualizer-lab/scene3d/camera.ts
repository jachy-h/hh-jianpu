/**
 * 三维场景的镜头参数。
 *
 * 镜头绕注视点偏移：lateral / height / back 分别对应 X / Y / Z。
 * 保持不变时，岛的屏幕位置会随前进方向持续上抬；降低 height
 * 可以减小俯角，让起伏曲线里的下坡真正显示出来。
 */
export interface CameraTuning {
  /** 0 = 镜头按拍距匀速前进，1 = 镜头在 Z 上紧跟球。 */
  follow: number;
  /** 镜头 Z 的阻尼系数；越大越紧跟目标。 */
  lambda: number;
  /** 镜头 Z 最多落后球多少，防止降帧/遮挡时整条路径飞出画面。 */
  maxLag: number;
  /** 镜头相对注视点的侧向偏移。 */
  lateral: number;
  /** 镜头相对注视点的高度。 */
  height: number;
  /** 镜头相对注视点的后退距离。 */
  back: number;
}

export const CAMERA_LOOK_TARGET_Y = 0.6;
export const CAMERA_LOOK_AHEAD = 1.6;

export const CAMERA_TUNING_LIMITS = {
  lateral: { min: 4, max: 30 },
  height: { min: 0.6, max: 20 },
  back: { min: 2, max: 30 },
} as const;

const DEFAULT_FOLLOW = {
  follow: 0,
  lambda: 6,
  maxLag: 8,
} as const;

export const DEFAULT_CAMERA_TUNING: CameraTuning = {
  ...DEFAULT_FOLLOW,
  lateral: 15,
  height: 8.8,
  back: 10.5,
};

/** 窄屏 / 触屏默认收紧侧向与后退，保持更紧凑的构图。 */
export const COMPACT_CAMERA_TUNING: CameraTuning = {
  ...DEFAULT_FOLLOW,
  lateral: 12,
  height: 8.8,
  back: 12,
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const normalizeCameraTuning = (tuning: CameraTuning): CameraTuning => ({
  follow: clamp(tuning.follow, 0, 1),
  lambda: clamp(tuning.lambda, 1, 12),
  maxLag: clamp(tuning.maxLag, 2, 12),
  lateral: clamp(tuning.lateral, CAMERA_TUNING_LIMITS.lateral.min, CAMERA_TUNING_LIMITS.lateral.max),
  height: clamp(tuning.height, CAMERA_TUNING_LIMITS.height.min, CAMERA_TUNING_LIMITS.height.max),
  back: clamp(tuning.back, CAMERA_TUNING_LIMITS.back.min, CAMERA_TUNING_LIMITS.back.max),
});

/** 与三维场景的 isMobile 判定保持一致：窄屏或触屏。 */
export const isCompactViewport = (width: number): boolean => {
  if (typeof window === 'undefined') return width < 720;
  const coarse = typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse)').matches;
  return width < 720 || coarse;
};

export const defaultCameraTuningFor = (compact: boolean): CameraTuning => ({
  ...(compact ? COMPACT_CAMERA_TUNING : DEFAULT_CAMERA_TUNING),
});

/** 镜头向下的俯角（度）。0° 几乎水平，数值越大越俯视。 */
export const cameraPitchDegrees = (
  tuning: Pick<CameraTuning, 'height' | 'lateral' | 'back'>,
): number => (
  Math.atan2(
    tuning.height - CAMERA_LOOK_TARGET_Y,
    Math.hypot(tuning.lateral, tuning.back + CAMERA_LOOK_AHEAD),
  ) * 180 / Math.PI
);
