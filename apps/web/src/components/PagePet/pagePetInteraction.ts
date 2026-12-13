/**
 * 「我的谱子」页宠物的交互配置纯函数。
 *
 * 只负责把「猫正在做什么」映射成 `@jachy/black-cat` 的视线参数，
 * 不依赖 DOM，便于单测。
 */

export type PagePetTrackingMode = 'rest' | 'walk' | 'run' | 'lie' | 'nap' | 'stretch' | 'jump';

export interface PointerTrackingProfile {
  readonly eyes: number;
  readonly head: number;
  readonly scope: 'window';
}

/**
 * `enabled` 由设备能力和系统偏好决定（精细指针、未开启减少动态、未隐藏）。
 * 返回 `null` 表示关闭视线跟随。
 */
export function resolvePointerTracking(
  mode: PagePetTrackingMode,
  enabled: boolean,
): PointerTrackingProfile | null {
  if (!enabled) return null;

  if (mode === 'walk' || mode === 'run') {
    // 走路时只转眼，不甩头，避免和步态抢动作。
    return { eyes: 0.45, head: 0, scope: 'window' };
  }

  if (mode === 'rest' || mode === 'stretch') {
    return { eyes: 0.65, head: 0.28, scope: 'window' };
  }

  if (mode === 'lie') {
    // 趴下时眼睛继续跟，头部转动减弱，免得整只猫晃。
    return { eyes: 0.55, head: 0.12, scope: 'window' };
  }

  // 跳跃和打盹/睡觉时不跟随，避免抢动作或打扰睡觉。
  return null;
}
