/**
 * 「我的谱子」页宠物的纯运动计算。
 *
 * 宠物用元素左侧的位移 `shift` 表示位置：0 是右下角原点，向左为负。
 * 这里只做边界、目标点和步进计算，不依赖 DOM，便于单测。
 */

export interface PatrolBounds {
  readonly min: number;
  readonly max: number;
}

export const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export const randomBetween = (min: number, max: number): number =>
  min + Math.random() * (max - min);

/**
 * 活动区宽度至少比猫宽 48px，最多 360px；窄屏按 45vw 收缩。
 * 返回值是元素左侧允许的位移范围，0 为最右侧。
 */
export function getPatrolBounds(petWidth: number, viewportWidth: number): PatrolBounds {
  const areaWidth = Math.max(petWidth + 48, Math.min(360, viewportWidth * 0.45));
  return { min: -(areaWidth - petWidth), max: 0 };
}

/**
 * 在活动区里挑一个和当前位置有明显距离的目标点。
 * `random` 可注入，方便测试稳定的分支。
 */
export function pickNextTarget(
  current: number,
  bounds: PatrolBounds,
  random: () => number = Math.random,
): number {
  const span = bounds.max - bounds.min;
  if (span <= 0) return bounds.min;

  const minTravel = Math.min(48, span * 0.5);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const target = bounds.min + random() * span;
    if (Math.abs(target - current) >= minTravel) return target;
  }

  const fallback = current - bounds.min < span / 2 ? bounds.max : bounds.min;
  if (Math.abs(fallback - current) >= 1) return fallback;
  return bounds.min + span / 2;
}

/** 朝目标点走一步，不越过目标。 */
export function stepToward(current: number, target: number, maxDelta: number): number {
  const diff = target - current;
  if (Math.abs(diff) <= maxDelta) return target;
  return current + Math.sign(diff) * maxDelta;
}

/** 目标在右侧返回 1，左侧返回 -1。 */
export function directionTo(current: number, target: number): 1 | -1 {
  return target >= current ? 1 : -1;
}

/** 跑动目标至少要离开起点 72px，避免起跑两步就到站。 */
export const RUN_TARGET_MIN_TRAVEL = 72;
/** 跑动目标还要覆盖活动区一半以上，保证有持续可见的位移。 */
export const RUN_TARGET_SPAN_RATIO = 0.55;

/**
 * 给跑步挑一个足够远的目标：优先落在活动区另一端附近，
 * 随机点离当前位置太近时退回到较远的一端。
 */
export function pickRunTarget(
  current: number,
  bounds: PatrolBounds,
  random: () => number = Math.random,
): number {
  const span = bounds.max - bounds.min;
  if (span <= 0) return bounds.min;

  const minTravel = Math.min(span, Math.max(RUN_TARGET_MIN_TRAVEL, span * RUN_TARGET_SPAN_RATIO));
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const target = bounds.min + random() * span;
    if (Math.abs(target - current) >= minTravel) return target;
  }

  const farEnd = bounds.max - current >= current - bounds.min ? bounds.max : bounds.min;
  if (Math.abs(farEnd - current) > 1) return farEnd;
  return bounds.min + span / 2;
}
