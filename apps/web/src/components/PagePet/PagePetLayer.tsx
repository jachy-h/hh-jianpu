import React, { useCallback, useEffect, useRef, useState } from 'react';
import { mountBlackCat, type MountedBlackCat } from '@jachy/black-cat';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useStore } from '../../store/useStore';
import {
  clamp,
  directionTo,
  getPatrolBounds,
  pickNextTarget,
  pickRestFacing,
  randomBetween,
  stepToward,
  type PatrolBounds,
} from './pagePetMotion';
import { resolvePointerTracking } from './pagePetInteraction';
import './page-pet.css';

// ============================================================
// 住在「我的谱子」右下角的小黑猫：短距离巡逻、坐下、打盹。
// 角色、动作和过渡全部来自 @jachy/black-cat，这里只负责位置、
// 行为节奏以及悬停/点击/右键这些页面级交互。
// ============================================================

const INITIAL_REST_MS = 3600;
const REST_MIN_MS = 1800;
const REST_MAX_MS = 5200;
const NAP_LIE_MS = 1500;
const NAP_SLEEP_MIN_MS = 8000;
const NAP_SLEEP_MAX_MS = 20_000;
const WALK_SPEED_MIN = 38;
const WALK_SPEED_MAX = 54;
const RUN_SPEED_MIN = 90;
const RUN_SPEED_MAX = 130;
const JUMP_MS = 1500;
const STRETCH_STAND_MS = 500;
const STRETCH_DURATION_MS = 1700;
const REACTION_MS = 1100;
const DISMISS_MS = 200;
const PET_HOVER_DELAY_MS = 1200;
const PET_RETRY_MS = 150;
const PET_RETRY_LIMIT_MS = 3000;
const PET_REACTION_MS = 1700;
const WAKE_SLEEPY_MS = 1600;
const WAVE_DURATION_MS = 1500;
const LANDING_DUST_MS = 460;

const SVG_NS = 'http://www.w3.org/2000/svg';

/** 包内 Dust 只在 run 姿态下绘制，落地时自己做一个脚底小尘团。 */
function createLandingDust(): SVGGElement {
  const group = document.createElementNS(SVG_NS, 'g');
  group.setAttribute('opacity', '0');
  group.setAttribute('pointer-events', 'none');
  group.setAttribute('data-page-pet-dust', '');
  const puffs: ReadonlyArray<readonly [number, number, number, number]> = [
    [-18, -2, 7, 3],
    [-8, -5, 6, 2.6],
    [2, -3, 7.5, 3.2],
    [14, -1, 6, 2.6],
    [-2, -8, 5, 2.2],
  ];
  for (const [cx, cy, rx, ry] of puffs) {
    const ellipse = document.createElementNS(SVG_NS, 'ellipse');
    ellipse.setAttribute('cx', String(cx));
    ellipse.setAttribute('cy', String(cy));
    ellipse.setAttribute('rx', String(rx));
    ellipse.setAttribute('ry', String(ry));
    ellipse.setAttribute('fill', '#34332c');
    group.append(ellipse);
  }
  return group;
}

type Direction = 1 | -1;
type PetMode = 'rest' | 'walk' | 'run' | 'nap' | 'stretch' | 'jump';
type NapPhase = 'lie' | 'sleep';
type StretchPhase = 'stand' | 'act';

interface PetBehavior {
  mode: PetMode;
  napPhase: NapPhase;
  stretchPhase: StretchPhase;
}

const PagePetLayer: React.FC = () => {
  const hidden = useStore((state) => state.pagePetHidden);
  const setPetHidden = useStore((state) => state.setPagePetHidden);
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  // 小屏幕手机上不养猫：连播放器和 rAF 都不启动。
  const smallScreen = useMediaQuery('(max-width: 639.98px)');
  // 视线跟随只对鼠标/触控板有意义，触屏不注册窗口指针监听。
  const finePointer = useMediaQuery('(pointer: fine)');

  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const hostRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const catRef = useRef<MountedBlackCat | null>(null);
  const dismissTimerRef = useRef<number | null>(null);
  const dustRef = useRef<SVGGElement | null>(null);
  const dustAnimationRef = useRef<Animation | null>(null);

  // 行为状态放在 ref 里，避免每帧触发 React 重渲染。
  const behaviorRef = useRef<PetBehavior>({ mode: 'rest', napPhase: 'lie', stretchPhase: 'stand' });
  const clockRef = useRef(0);
  const lastFrameRef = useRef(0);
  const deadlineRef = useRef(INITIAL_REST_MS);
  const shiftRef = useRef(0);
  const targetShiftRef = useRef<number | null>(null);
  const speedRef = useRef(WALK_SPEED_MIN);
  const directionRef = useRef<Direction>(-1);
  const boundsRef = useRef<PatrolBounds>({ min: -48, max: 0 });
  const hoverRef = useRef(false);
  const reactionUntilRef = useRef(0);
  const stretchStartedAtRef = useRef(0);
  const lastShiftRef = useRef(Number.NaN);
  const petAtRef = useRef(0);
  const petDeadlineRef = useRef(0);
  const trackingKeyRef = useRef('');

  /** 把当前位置写到 DOM；只在变化时写。朝向由包内 `setFacing` 负责。 */
  const syncTransform = useCallback(() => {
    if (wrapperRef.current && shiftRef.current !== lastShiftRef.current) {
      lastShiftRef.current = shiftRef.current;
      wrapperRef.current.style.transform = `translate3d(${shiftRef.current.toFixed(2)}px, 0, 0)`;
    }
  }, []);

  const applyFacing = useCallback((direction: Direction) => {
    catRef.current?.setFacing(direction === 1 ? 'right' : 'left');
  }, []);

  /** 行为切换时按模式更新视线跟随；相同配置不重复下发给包。 */
  const applyTracking = useCallback((mode: PetMode) => {
    const cat = catRef.current;
    if (!cat) return;
    const profile = resolvePointerTracking(mode, finePointer && !reduceMotion && !hidden);
    const key = profile ? `${profile.eyes}:${profile.head}` : 'off';
    if (trackingKeyRef.current === key) return;
    trackingKeyRef.current = key;
    cat.setPointerTracking(profile ?? false);
  }, [finePointer, hidden, reduceMotion]);

  const playLandingDust = useCallback(() => {
    const dust = dustRef.current;
    if (!dust) return;
    dustAnimationRef.current?.cancel();
    dust.setAttribute('opacity', '0');
    dustAnimationRef.current = dust.animate(
      [
        { opacity: 0, transform: 'translateY(0) scale(0.45)' },
        { opacity: 0.45, transform: 'translateY(-1px) scale(1)', offset: 0.22 },
        { opacity: 0, transform: 'translateY(-6px) scale(1.55)' },
      ],
      { duration: LANDING_DUST_MS, easing: 'ease-out' },
    );
  }, []);

  const playState = useCallback((state: string) => {
    const cat = catRef.current;
    if (!cat || cat.state === state) return;
    cat.play(state);
  }, []);

  // 挂载包的播放器；自动播放关闭，由页面自己的 rAF 推进。
  useEffect(() => {
    if (smallScreen) return undefined;
    const host = hostRef.current;
    if (!host) return undefined;
    const cat = mountBlackCat(host, {
      initialState: 'sit',
      facing: 'left',
      autoplay: false,
      label: '小黑猫',
    });
    catRef.current = cat;
    // 新实例默认关闭视线，交给行为循环按模式下发。
    trackingKeyRef.current = '';

    // 脚底尘团：只负责落地反馈，位置由包的 ground 附件点跟随。
    const dust = createLandingDust();
    cat.attach('ground', dust);
    dustRef.current = dust;

    return () => {
      dustAnimationRef.current?.cancel();
      dustAnimationRef.current = null;
      dustRef.current = null;
      cat.destroy();
      catRef.current = null;
    };
  }, [smallScreen]);

  // 视口变化时重新计算活动区，避免猫跑出右下角。
  useEffect(() => {
    const updateBounds = () => {
      const wrapper = wrapperRef.current;
      if (!wrapper) return;
      const petWidth = wrapper.getBoundingClientRect().width;
      if (petWidth <= 0) return;
      const bounds = getPatrolBounds(petWidth, window.innerWidth);
      boundsRef.current = bounds;
      shiftRef.current = clamp(shiftRef.current, bounds.min, bounds.max);
      if (targetShiftRef.current !== null) {
        targetShiftRef.current = clamp(targetShiftRef.current, bounds.min, bounds.max);
      }
      syncTransform();
    };

    updateBounds();
    window.addEventListener('resize', updateBounds);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateBounds);
    if (observer && wrapperRef.current) observer.observe(wrapperRef.current);
    return () => {
      window.removeEventListener('resize', updateBounds);
      observer?.disconnect();
    };
  }, [syncTransform]);

  // 页面隐藏或减少动态时停止推进；恢复时从坐下重新开始。
  useEffect(() => {
    const cat = catRef.current;
    if (smallScreen || !cat) return undefined;

    if (hidden) {
      setVisible(false);
      setLeaving(false);
      cat.setPointerTracking(false);
      trackingKeyRef.current = 'off';
      dustAnimationRef.current?.cancel();
      dustRef.current?.setAttribute('opacity', '0');
      return undefined;
    }

    setVisible(true);

    if (reduceMotion) {
      setLeaving(false);
      cat.setPointerTracking(false);
      trackingKeyRef.current = 'off';
      dustAnimationRef.current?.cancel();
      dustRef.current?.setAttribute('opacity', '0');
      cat.setExpression(null);
      playState('sit');
      cat.advance(4000);
      shiftRef.current = 0;
      directionRef.current = -1;
      cat.setFacing('left');
      behaviorRef.current = { mode: 'rest', napPhase: 'lie', stretchPhase: 'stand' };
      targetShiftRef.current = null;
      syncTransform();
      return undefined;
    }

    shiftRef.current = 0;
    targetShiftRef.current = null;
    speedRef.current = WALK_SPEED_MIN;
    directionRef.current = -1;
    cat.setFacing('left');
    clockRef.current = 0;
    lastFrameRef.current = 0;
    reactionUntilRef.current = 0;
    hoverRef.current = false;
    petAtRef.current = 0;
    petDeadlineRef.current = 0;
    deadlineRef.current = INITIAL_REST_MS;
    behaviorRef.current = { mode: 'rest', napPhase: 'lie', stretchPhase: 'stand' };
    playState('sit');
    cat.setExpression(null);
    syncTransform();

    const startMove = (mode: 'walk' | 'run', minSpeed: number, maxSpeed: number) => {
      const bounds = boundsRef.current;
      const target = pickNextTarget(shiftRef.current, bounds);
      targetShiftRef.current = target;
      directionRef.current = directionTo(shiftRef.current, target);
      cat.setFacing(directionRef.current === 1 ? 'right' : 'left');
      speedRef.current = randomBetween(minSpeed, maxSpeed);
      behaviorRef.current.mode = mode;
      playState(mode === 'run' ? 'run' : 'walk');
    };

    const startNap = () => {
      behaviorRef.current = { mode: 'nap', napPhase: 'lie', stretchPhase: 'stand' };
      playState('lie');
      deadlineRef.current = clockRef.current + NAP_LIE_MS;
    };

    const startStretch = () => {
      behaviorRef.current = { mode: 'stretch', napPhase: 'lie', stretchPhase: 'stand' };
      stretchStartedAtRef.current = clockRef.current;
      playState('idle');
      deadlineRef.current = clockRef.current + STRETCH_STAND_MS;
    };

    /** 坐下休息时更常朝左；悬停期间保留用户靠近时选定的朝向。 */
    const faceRest = () => {
      if (hoverRef.current) return;
      const facing = pickRestFacing(directionRef.current);
      if (facing === directionRef.current) return;
      directionRef.current = facing;
      cat.setFacing(facing === 1 ? 'right' : 'left');
    };

    const enterRest = () => {
      behaviorRef.current.mode = 'rest';
      targetShiftRef.current = null;
      faceRest();
      deadlineRef.current = clockRef.current + randomBetween(REST_MIN_MS, REST_MAX_MS);
      if (hoverRef.current) cat.setExpression('curious');
    };

    /** 悬停够久后招手 + 爱心；等不到坐姿就重试，超时放弃。 */
    const tryHoverPet = (clock: number) => {
      if (!hoverRef.current || petAtRef.current <= 0 || clock < petAtRef.current) return;
      const behavior = behaviorRef.current;
      if (behavior.mode === 'jump' || behavior.mode === 'nap') {
        petAtRef.current = 0;
        return;
      }
      if (cat.state !== 'sit') {
        petAtRef.current = clock > petDeadlineRef.current ? 0 : clock + PET_RETRY_MS;
        return;
      }
      if (!cat.playAction('wave')) {
        petAtRef.current = clock > petDeadlineRef.current ? 0 : clock + PET_RETRY_MS;
        return;
      }
      cat.setLayer('heart', true);
      cat.setExpression('happy');
      reactionUntilRef.current = clock + PET_REACTION_MS;
      petAtRef.current = 0;
      behaviorRef.current = { mode: 'rest', napPhase: 'lie', stretchPhase: 'stand' };
      targetShiftRef.current = null;
      deadlineRef.current = clock + WAVE_DURATION_MS;
    };

    const update = (delta: number) => {
      const clock = clockRef.current;

      if (reactionUntilRef.current > 0 && clock >= reactionUntilRef.current) {
        reactionUntilRef.current = 0;
        cat.setExpression(hoverRef.current ? 'curious' : null);
      }

      applyTracking(behaviorRef.current.mode);
      tryHoverPet(clock);

      const behavior = behaviorRef.current;
      const hovered = hoverRef.current;

      if (behavior.mode === 'jump') {
        if (clock < deadlineRef.current) return;
        playState('sit');
        enterRest();
        return;
      }

      if (behavior.mode === 'nap') {
        // 悬停不打断打盹；等鼠标离开后再按计时醒。
        if (hovered || clock < deadlineRef.current) return;
        if (behavior.napPhase === 'lie') {
          behavior.napPhase = 'sleep';
          playState('sleep');
          deadlineRef.current = clock + randomBetween(NAP_SLEEP_MIN_MS, NAP_SLEEP_MAX_MS);
        } else {
          playState('sit');
          enterRest();
        }
        return;
      }

      if (behavior.mode === 'walk' || behavior.mode === 'run') {
        // 悬停时原地坐下，离开后重新排下一次动作。
        if (hovered) {
          playState('sit');
          enterRest();
          return;
        }
        const target = targetShiftRef.current;
        if (target === null) {
          enterRest();
          return;
        }
        shiftRef.current = stepToward(shiftRef.current, target, (speedRef.current * delta) / 1000);
        if (shiftRef.current === target) {
          targetShiftRef.current = null;
          playState('sit');
          enterRest();
        }
        return;
      }

      if (behavior.mode === 'stretch') {
        if (clock - stretchStartedAtRef.current > 3000) {
          playState('sit');
          enterRest();
          return;
        }
        if (clock < deadlineRef.current) return;
        if (behavior.stretchPhase === 'stand') {
          // 动作要求 stand 姿态；从 sit 过来时等状态机真正落到 idle。
          if (cat.state !== 'idle') {
            playState('idle');
            deadlineRef.current = clock + 120;
            return;
          }
          behavior.stretchPhase = 'act';
          const played = cat.playAction('stretch');
          deadlineRef.current = clock + (played ? STRETCH_DURATION_MS : 0);
          if (!played) {
            playState('sit');
            enterRest();
          }
        } else {
          playState('sit');
          enterRest();
        }
        return;
      }

      if (hovered) return;
      if (clock < deadlineRef.current) return;
      // 等站姿/坐姿稳定后再安排下一个动作，避免在趴下或跑动过渡中起步。
      if (cat.state !== 'sit' && cat.state !== 'idle') {
        deadlineRef.current = clock + 150;
        return;
      }

      const roll = Math.random() * 100;
      if (roll < 45) {
        startMove('walk', WALK_SPEED_MIN, WALK_SPEED_MAX);
      } else if (roll < 60) {
        startMove('run', RUN_SPEED_MIN, RUN_SPEED_MAX);
      } else if (roll < 85) {
        startNap();
      } else if (roll < 95) {
        startStretch();
      } else {
        deadlineRef.current = clock + randomBetween(REST_MIN_MS, REST_MAX_MS);
      }
    };

    let raf = 0;
    const loop = (now: number) => {
      if (lastFrameRef.current === 0) lastFrameRef.current = now;
      const delta = Math.min(now - lastFrameRef.current, 64);
      lastFrameRef.current = now;

      if (!document.hidden) {
        clockRef.current += delta;
        const events = cat.advance(delta);
        // 跳跃落地扬尘：自己画脚底尘团，包内 Dust 只在 run 姿态可见。
        for (const event of events) {
          if (event.name === 'land') playLandingDust();
        }
        update(delta);
        syncTransform();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const handleVisibilityChange = () => {
      lastFrameRef.current = 0;
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [applyTracking, hidden, playLandingDust, playState, reduceMotion, smallScreen, syncTransform]);

  useEffect(() => () => {
    if (dismissTimerRef.current !== null) window.clearTimeout(dismissTimerRef.current);
  }, []);

  const handlePointerEnter = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch' || reduceMotion) return;
    hoverRef.current = true;

    // 从哪边靠近就朝哪边转身；脚底锚点由包内 setFacing 保持。
    const rect = event.currentTarget.getBoundingClientRect();
    const faceRight = event.clientX >= rect.left + rect.width / 2;
    directionRef.current = faceRight ? 1 : -1;
    applyFacing(directionRef.current);

    if (behaviorRef.current.mode === 'nap' || behaviorRef.current.mode === 'jump') return;
    catRef.current?.setExpression('curious');
    petAtRef.current = clockRef.current + PET_HOVER_DELAY_MS;
    petDeadlineRef.current = petAtRef.current + PET_RETRY_LIMIT_MS;
  }, [applyFacing, reduceMotion]);

  const handlePointerLeave = useCallback(() => {
    hoverRef.current = false;
    petAtRef.current = 0;
    if (reactionUntilRef.current === 0) catRef.current?.setExpression(null);
  }, []);

  const handleClick = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (reduceMotion) return;
    const cat = catRef.current;
    if (!cat) return;

    petAtRef.current = 0;
    targetShiftRef.current = null;
    if (behaviorRef.current.mode === 'jump') return;

    if (behaviorRef.current.mode === 'nap') {
      // 先坐起来，短暂 sleepy，再由 update 恢复；不直接弹成 happy。
      behaviorRef.current = { mode: 'rest', napPhase: 'lie', stretchPhase: 'stand' };
      playState('sit');
      cat.setExpression('sleepy');
      reactionUntilRef.current = clockRef.current + WAKE_SLEEPY_MS;
      deadlineRef.current = clockRef.current + WAKE_SLEEPY_MS;
    } else {
      behaviorRef.current.mode = 'jump';
      playState('jump');
      deadlineRef.current = clockRef.current + JUMP_MS;
      cat.setExpression('happy');
      reactionUntilRef.current = clockRef.current + REACTION_MS;
    }
  }, [playState, reduceMotion]);

  const handleContextMenu = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (dismissTimerRef.current !== null) return;

    petAtRef.current = 0;
    setLeaving(true);
    dismissTimerRef.current = window.setTimeout(() => {
      dismissTimerRef.current = null;
      setPetHidden(true);
    }, DISMISS_MS);
  }, [setPetHidden]);

  if (smallScreen) return null;

  return (
    <div className="page-pet-layer" aria-hidden="true">
      <div
        ref={wrapperRef}
        className={`page-pet${visible ? ' page-pet--visible' : ''}${leaving ? ' page-pet--leaving' : ''}`}
      >
        <div ref={hostRef} className="page-pet__art" />
        <div
          className="page-pet__hit"
          title="点我跳一下，停一会儿我会招手；右键让我躲起来"
          onPointerEnter={handlePointerEnter}
          onPointerLeave={handlePointerLeave}
          onClick={handleClick}
          onContextMenu={handleContextMenu}
        />
      </div>
    </div>
  );
};

export default PagePetLayer;
