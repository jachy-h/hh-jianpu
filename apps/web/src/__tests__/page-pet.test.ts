import { describe, expect, it } from 'vitest';
import {
  directionTo,
  getPatrolBounds,
  pickNextTarget,
  pickRunTarget,
  stepToward,
} from '../components/PagePet/pagePetMotion';
import { resolvePointerTracking } from '../components/PagePet/pagePetInteraction';
import { PAGE_PET_HIT_HINT } from '../pagePetConfig';

describe('pagePetMotion', () => {
  it('desktop keeps the pet inside a 360px playground', () => {
    expect(getPatrolBounds(220, 1440)).toEqual({ min: -140, max: 0 });
  });

  it('narrow screens still leave room for a short walk', () => {
    expect(getPatrolBounds(172, 390)).toEqual({ min: -48, max: 0 });
  });

  it('always picks a target inside the playground with visible travel', () => {
    const bounds = { min: -140, max: 0 };
    const target = pickNextTarget(0, bounds, () => 0.5);
    expect(target).toBeGreaterThanOrEqual(bounds.min);
    expect(target).toBeLessThanOrEqual(bounds.max);
    expect(Math.abs(target)).toBeGreaterThanOrEqual(48);
  });

  it('switches to the other end when random keeps returning the current edge', () => {
    expect(pickNextTarget(0, { min: -140, max: 0 }, () => 0)).toBe(-140);
    expect(pickNextTarget(-140, { min: -140, max: 0 }, () => 0)).toBe(0);
  });

  it('walks toward the target without overshooting', () => {
    expect(stepToward(0, -140, 10)).toBe(-10);
    expect(stepToward(-130, -140, 10)).toBe(-140);
    expect(stepToward(-140, -140, 10)).toBe(-140);
  });

  it('turns toward the side of the target', () => {
    expect(directionTo(0, -140)).toBe(-1);
    expect(directionTo(-140, 0)).toBe(1);
    expect(directionTo(-20, -20)).toBe(1);
  });

  it('picks a run target far enough to keep moving', () => {
    const bounds = { min: -140, max: 0 };
    expect(pickRunTarget(0, bounds, () => 0.1)).toBe(-126);
    expect(pickRunTarget(0, bounds, () => 0.5)).toBe(-140);
    expect(pickRunTarget(-140, bounds, () => 0.5)).toBe(0);
  });

  it('keeps run targets inside the playground even on short stages', () => {
    const bounds = { min: -48, max: 0 };
    const target = pickRunTarget(0, bounds, () => 0.5);
    expect(target).toBeGreaterThanOrEqual(bounds.min);
    expect(target).toBeLessThanOrEqual(bounds.max);
    expect(Math.abs(target)).toBe(48);
  });
});

describe('page pet copy', () => {
  it('no longer mentions invite codes', () => {
    expect(PAGE_PET_HIT_HINT).not.toContain('邀请码');
  });
});

describe('resolvePointerTracking', () => {
  it('matches the cursor with eyes and a light head turn while resting', () => {
    expect(resolvePointerTracking('rest', true)).toEqual({ eyes: 0.65, head: 0.28, scope: 'window' });
  });

  it('keeps the eyes on the cursor with less head movement while lying down', () => {
    expect(resolvePointerTracking('lie', true)).toEqual({ eyes: 0.55, head: 0.12, scope: 'window' });
  });

  it('only moves the eyes while walking or running', () => {
    expect(resolvePointerTracking('walk', true)).toEqual({ eyes: 0.45, head: 0, scope: 'window' });
    expect(resolvePointerTracking('run', true)).toEqual({ eyes: 0.45, head: 0, scope: 'window' });
  });

  it('stays off while jumping, napping or when the device cannot hover', () => {
    expect(resolvePointerTracking('jump', true)).toBeNull();
    expect(resolvePointerTracking('nap', true)).toBeNull();
    expect(resolvePointerTracking('rest', false)).toBeNull();
  });
});
