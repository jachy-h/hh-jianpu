import React, { useCallback, useEffect, useRef, useState } from 'react';
import { mountBlackCat, type MountedBlackCat } from '@jachy/black-cat';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import {
  PAGE_PET_HIT_HINT,
  PAGE_PET_INVITE_BUBBLE_MS,
  PAGE_PET_INVITE_CODES,
  PAGE_PET_INVITE_EMPTY_MESSAGE,
  PAGE_PET_INVITE_ERROR_MESSAGE,
  PAGE_PET_INVITE_LOADING_MESSAGE,
  pickPagePetInviteCode,
} from '../../pagePetConfig';
import { listAvailableCommunityInvites } from '../../services/communityInvites';
import { useStore } from '../../store/useStore';
import Tooltip from '../ui/Tooltip';
import {
  clamp,
  directionTo,
  getPatrolBounds,
  pickNextTarget,
  pickRunTarget,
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
/** 鼠标连续没有动作这么久，就在下一个稳定坐姿趴下睡觉。 */
const IDLE_SLEEP_MS = 30_000;
const NAP_WAKE_TIMEOUT_MS = 2500;
const WALK_SPEED_MIN = 38;
const WALK_SPEED_MAX = 54;
const RUN_SPEED_MIN = 120;
const RUN_SPEED_MAX = 160;
const STRETCH_STAND_MS = 500;
const STRETCH_DURATION_MS = 1700;
const DISMISS_MS = 200;
const HOVER_ACTION_DELAY_MS = 1200;
const HOVER_ACTION_COOLDOWN_MS = 4000;
const HOVER_RETRY_MS = 300;
const HOVER_LIE_MS = 2600;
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
type PetMode = 'rest' | 'walk' | 'run' | 'lie' | 'nap' | 'stretch' | 'jump';
type NapPhase = 'lie' | 'sleep' | 'wake';
type NapReason = 'short' | 'idle';
type StretchPhase = 'stand' | 'act';

interface PetBehavior {
  mode: PetMode;
  napPhase: NapPhase;
  napReason: NapReason;
  stretchPhase: StretchPhase;
}

const REST_BEHAVIOR: PetBehavior = {
  mode: 'rest',
  napPhase: 'lie',
  napReason: 'short',
  stretchPhase: 'stand',
};

type InviteBubble =
  | { readonly kind: 'loading' }
  | { readonly kind: 'code'; readonly code: string }
  | { readonly kind: 'empty' }
  | { readonly kind: 'error' };

function inviteBubbleMessage(bubble: InviteBubble): string {
  switch (bubble.kind) {
    case 'loading':
      return PAGE_PET_INVITE_LOADING_MESSAGE;
    case 'empty':
      return PAGE_PET_INVITE_EMPTY_MESSAGE;
    case 'error':
      return PAGE_PET_INVITE_ERROR_MESSAGE;
    case 'code':
      return bubble.code;
  }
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
  const [inviteBubble, setInviteBubble] = useState<InviteBubble | null>(null);

  const hostRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const catRef = useRef<MountedBlackCat | null>(null);
  const dismissTimerRef = useRef<number | null>(null);
  const inviteBubbleTimerRef = useRef<number | null>(null);
  const inviteRequestRef = useRef(0);
  const inviteBubbleOpenRef = useRef(false);
  const dustRef = useRef<SVGGElement | null>(null);
  const dustAnimationRef = useRef<Animation | null>(null);

  // 行为状态放在 ref 里，避免每帧触发 React 重渲染。
  const behaviorRef = useRef<PetBehavior>({ ...REST_BEHAVIOR });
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
  const lastActivityRef = useRef(0);
  const napStartedAtRef = useRef(0);
  const hoverNextAtRef = useRef(0);
  const hoverUntilRef = useRef(0);
  const trackingKeyRef = useRef('');

  /** 把当前位置写到 DOM；只在变化时写。朝向由包内 `setFacing` 负责。 */
  const syncTransform = useCallback(() => {
    if (wrapperRef.current && shiftRef.current !== lastShiftRef.current) {
      lastShiftRef.current = shiftRef.current;
      wrapperRef.current.style.transform = `translate3d(${shiftRef.current.toFixed(2)}px, 0, 0)`;
    }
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

  const clearInviteBubbleTimer = useCallback(() => {
    if (inviteBubbleTimerRef.current !== null) {
      window.clearTimeout(inviteBubbleTimerRef.current);
      inviteBubbleTimerRef.current = null;
    }
  }, []);

  const closeInviteBubble = useCallback(() => {
    if (!inviteBubbleOpenRef.current) return;
    inviteBubbleOpenRef.current = false;
    inviteRequestRef.current += 1;
    clearInviteBubbleTimer();
    setInviteBubble(null);

    const clock = clockRef.current;
    lastActivityRef.current = clock;
    deadlineRef.current = clock + randomBetween(REST_MIN_MS, REST_MAX_MS);
    hoverRef.current = false;
    hoverNextAtRef.current = 0;
    hoverUntilRef.current = 0;
    reactionUntilRef.current = 0;
    catRef.current?.setExpression(null);
  }, [clearInviteBubbleTimer]);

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
      closeInviteBubble();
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
      behaviorRef.current = { ...REST_BEHAVIOR };
      targetShiftRef.current = null;
      hoverNextAtRef.current = 0;
      hoverUntilRef.current = 0;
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
    hoverNextAtRef.current = 0;
    hoverUntilRef.current = 0;
    lastActivityRef.current = 0;
    napStartedAtRef.current = 0;
    deadlineRef.current = INITIAL_REST_MS;
    behaviorRef.current = { ...REST_BEHAVIOR };
    playState('sit');
    cat.setExpression(null);
    syncTransform();

    const faceLeft = () => {
      directionRef.current = -1;
      cat.setFacing('left');
    };

    const startMove = (mode: 'walk' | 'run', minSpeed: number, maxSpeed: number) => {
      const bounds = boundsRef.current;
      const current = shiftRef.current;
      const target = mode === 'run' ? pickRunTarget(current, bounds) : pickNextTarget(current, bounds);
      if (Math.abs(target - current) < 1) {
        playState('sit');
        enterRest();
        return;
      }
      targetShiftRef.current = target;
      directionRef.current = directionTo(current, target);
      cat.setFacing(directionRef.current === 1 ? 'right' : 'left');
      speedRef.current = randomBetween(minSpeed, maxSpeed);
      behaviorRef.current.mode = mode;
      playState(mode === 'run' ? 'run' : 'walk');
    };

    const startNap = (reason: NapReason) => {
      behaviorRef.current = { mode: 'nap', napPhase: 'lie', napReason: reason, stretchPhase: 'stand' };
      napStartedAtRef.current = clockRef.current;
      targetShiftRef.current = null;
      faceLeft();
      cat.setExpression(null);
      playState('lie');
      deadlineRef.current = clockRef.current + NAP_LIE_MS;
    };

    const startHoverLie = () => {
      behaviorRef.current = { mode: 'lie', napPhase: 'lie', napReason: 'short', stretchPhase: 'stand' };
      targetShiftRef.current = null;
      faceLeft();
      playState('lie');
      deadlineRef.current = clockRef.current + HOVER_LIE_MS;
    };

    const startStretch = () => {
      behaviorRef.current = { mode: 'stretch', napPhase: 'lie', napReason: 'short', stretchPhase: 'stand' };
      targetShiftRef.current = null;
      faceLeft();
      stretchStartedAtRef.current = clockRef.current;
      playState('idle');
      deadlineRef.current = clockRef.current + STRETCH_STAND_MS;
    };

    /** 所有静止姿态一律朝左；只有向右走/跑时才转身。 */
    const enterRest = () => {
      behaviorRef.current = { ...REST_BEHAVIOR };
      targetShiftRef.current = null;
      faceLeft();
      deadlineRef.current = clockRef.current + randomBetween(REST_MIN_MS, REST_MAX_MS);
      if (hoverRef.current) {
        cat.setExpression('curious');
        if (hoverNextAtRef.current === 0 && hoverUntilRef.current === 0) {
          hoverNextAtRef.current = clockRef.current + HOVER_ACTION_DELAY_MS;
        }
      }
    };

    /** 睡眠中醒来的过渡：sleep → lie → sit，期间先显示 sleepy。 */
    const wakeFromNap = () => {
      const behavior = behaviorRef.current;
      if (behavior.mode !== 'nap' || behavior.napPhase === 'wake') return;
      if (behavior.napPhase === 'sleep') {
        behavior.napPhase = 'wake';
        playState('lie');
        cat.setExpression('sleepy');
        reactionUntilRef.current = clockRef.current + WAKE_SLEEPY_MS;
        deadlineRef.current = clockRef.current + NAP_WAKE_TIMEOUT_MS;
        return;
      }
      playState('sit');
      enterRest();
    };

    /** 悬停轻互动：招手 + 爱心 / 趴下片刻 / 伸懒腰，动作之间留冷却。 */
    const tryHoverPet = (clock: number) => {
      if (!hoverRef.current || hoverUntilRef.current > 0) return;
      if (hoverNextAtRef.current <= 0 || clock < hoverNextAtRef.current) return;
      const behavior = behaviorRef.current;
      if (behavior.mode !== 'rest' || cat.state !== 'sit') return;

      hoverNextAtRef.current = 0;
      const roll = Math.random();
      if (roll < 0.5) {
        if (!cat.playAction('wave')) {
          hoverNextAtRef.current = clock + HOVER_RETRY_MS;
          return;
        }
        cat.setLayer('heart', true);
        cat.setExpression('happy');
        reactionUntilRef.current = clock + PET_REACTION_MS;
        hoverUntilRef.current = clock + PET_REACTION_MS;
        deadlineRef.current = clock + WAVE_DURATION_MS;
        return;
      }

      if (roll < 0.75) {
        startHoverLie();
        hoverUntilRef.current = clock + HOVER_LIE_MS + HOVER_RETRY_MS;
        return;
      }

      startStretch();
      hoverUntilRef.current = clock + STRETCH_STAND_MS + STRETCH_DURATION_MS + HOVER_RETRY_MS * 2;
    };

    /** 动作结束后重新允许悬停互动，并保持 curious 表情。 */
    const updateHoverTimer = (clock: number) => {
      if (!hoverRef.current) {
        hoverNextAtRef.current = 0;
        hoverUntilRef.current = 0;
        return;
      }
      if (hoverUntilRef.current > 0 && clock >= hoverUntilRef.current) {
        hoverUntilRef.current = 0;
        hoverNextAtRef.current = clock + HOVER_ACTION_COOLDOWN_MS;
        if (reactionUntilRef.current === 0) cat.setExpression('curious');
      }
    };

    const update = (delta: number) => {
      if (inviteBubbleOpenRef.current) {
        if (trackingKeyRef.current !== 'off') {
          cat.setPointerTracking(false);
          trackingKeyRef.current = 'off';
        }
        return;
      }

      const clock = clockRef.current;
      const idleFor = clock - lastActivityRef.current;

      if (reactionUntilRef.current > 0 && clock >= reactionUntilRef.current) {
        reactionUntilRef.current = 0;
        cat.setExpression(hoverRef.current ? 'curious' : null);
      }

      applyTracking(behaviorRef.current.mode);
      updateHoverTimer(clock);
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
        // 空闲睡眠只在鼠标再次活动时叫醒；随机小盹按计时醒。
        if (behavior.napReason === 'idle' && lastActivityRef.current > napStartedAtRef.current) {
          wakeFromNap();
          return;
        }
        if (behavior.napPhase === 'wake') {
          if (cat.state === 'lie' || clock >= deadlineRef.current) {
            playState('sit');
            enterRest();
          }
          return;
        }
        if (clock < deadlineRef.current) return;
        if (behavior.napPhase === 'lie') {
          // 先等趴下的过渡真正结束，避免在半空中切到 sleep。
          if (cat.state !== 'lie') {
            deadlineRef.current = clock + 120;
            return;
          }
          behavior.napPhase = 'sleep';
          playState('sleep');
          deadlineRef.current = behavior.napReason === 'idle'
            ? Number.POSITIVE_INFINITY
            : clock + randomBetween(NAP_SLEEP_MIN_MS, NAP_SLEEP_MAX_MS);
        } else {
          behavior.napPhase = 'wake';
          playState('lie');
          deadlineRef.current = clock + NAP_WAKE_TIMEOUT_MS;
        }
        return;
      }

      if (behavior.mode === 'lie') {
        if (clock < deadlineRef.current) return;
        playState('sit');
        enterRest();
        return;
      }

      if (behavior.mode === 'walk' || behavior.mode === 'run') {
        const target = targetShiftRef.current;
        if (target === null) {
          playState('sit');
          enterRest();
          return;
        }
        // 等包内状态机离开 sit 再移动：起身过渡期间原地不滑步，
        // run-start 这类起跑前摇可以边起步边移动。
        if (cat.state !== 'walk' && cat.state !== 'run' && cat.state !== 'idle') return;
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

      // 悬停期间只做轻互动，不巡逻、不打盹。
      if (hovered) return;
      // 等站姿/坐姿稳定后再安排下一个动作，避免在趴下或跑动过渡中起步。
      if (cat.state !== 'sit' && cat.state !== 'idle') {
        deadlineRef.current = clock + 150;
        return;
      }
      // 鼠标长时间没动：先让当前这一趟走完，再趴下睡觉。
      if (idleFor >= IDLE_SLEEP_MS) {
        startNap('idle');
        return;
      }
      if (clock < deadlineRef.current) return;

      const roll = Math.random() * 100;
      if (roll < 42) {
        startMove('walk', WALK_SPEED_MIN, WALK_SPEED_MAX);
      } else if (roll < 58) {
        startMove('run', RUN_SPEED_MIN, RUN_SPEED_MAX);
      } else if (roll < 78) {
        startNap('short');
      } else if (roll < 90) {
        startStretch();
      } else {
        deadlineRef.current = clock + randomBetween(REST_MIN_MS, REST_MAX_MS);
      }
    };

    // 只记录最后一次输入时间，不在 rAF 里轮询事件。
    const markActivity = () => {
      lastActivityRef.current = clockRef.current;
    };
    const activityEvents: ReadonlyArray<readonly [string, AddEventListenerOptions | undefined]> = [
      ['pointermove', { passive: true }],
      ['pointerdown', { passive: true }],
      ['wheel', { passive: true }],
      ['keydown', undefined],
      ['scroll', { passive: true }],
    ];
    for (const [name, options] of activityEvents) {
      window.addEventListener(name, markActivity, options);
    }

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
      if (document.hidden) {
        closeInviteBubble();
      } else {
        // 切回页面时重新计时，避免刚回来就被判定为空闲。
        lastActivityRef.current = clockRef.current;
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelAnimationFrame(raf);
      for (const [name, options] of activityEvents) {
        window.removeEventListener(name, markActivity, options);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [applyTracking, closeInviteBubble, hidden, playLandingDust, playState, reduceMotion, smallScreen, syncTransform]);

  useEffect(() => () => {
    if (dismissTimerRef.current !== null) window.clearTimeout(dismissTimerRef.current);
    if (inviteBubbleTimerRef.current !== null) window.clearTimeout(inviteBubbleTimerRef.current);
    inviteBubbleOpenRef.current = false;
    inviteRequestRef.current += 1;
  }, []);

  const handlePointerEnter = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch' || reduceMotion || inviteBubbleOpenRef.current) return;
    hoverRef.current = true;
    lastActivityRef.current = clockRef.current;
    hoverNextAtRef.current = clockRef.current + HOVER_ACTION_DELAY_MS;
    hoverUntilRef.current = 0;

    // 悬停不再按鼠标所在侧转身；跳跃和打盹中的姿态也保持原朝向。
    if (behaviorRef.current.mode === 'nap' || behaviorRef.current.mode === 'jump') return;
    catRef.current?.setExpression('curious');
  }, [reduceMotion]);

  const handlePointerLeave = useCallback(() => {
    hoverRef.current = false;
    hoverNextAtRef.current = 0;
    hoverUntilRef.current = 0;
    if (!inviteBubbleOpenRef.current && reactionUntilRef.current === 0) {
      catRef.current?.setExpression(null);
    }
  }, []);

  const handleClick = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const cat = catRef.current;
    if (!cat) return;

    if (inviteBubbleOpenRef.current) {
      closeInviteBubble();
      return;
    }

    // 气泡显示期间小猫保持静止：停在当前位置，收起移动与互动状态。
    lastActivityRef.current = clockRef.current;
    targetShiftRef.current = null;
    hoverRef.current = false;
    hoverNextAtRef.current = 0;
    hoverUntilRef.current = 0;
    reactionUntilRef.current = 0;
    behaviorRef.current = { ...REST_BEHAVIOR };
    directionRef.current = -1;
    cat.setFacing('left');
    cat.setExpression(null);
    cat.setPointerTracking(false);
    trackingKeyRef.current = 'off';
    playState('sit');

    inviteBubbleOpenRef.current = true;
    clearInviteBubbleTimer();
    const requestId = inviteRequestRef.current + 1;
    inviteRequestRef.current = requestId;
    setInviteBubble({ kind: 'loading' });

    void (async () => {
      let next: InviteBubble;
      try {
        const available = await listAvailableCommunityInvites(PAGE_PET_INVITE_CODES);
        const code = pickPagePetInviteCode(available);
        next = code ? { kind: 'code', code } : { kind: 'empty' };
      } catch {
        next = { kind: 'error' };
      }
      if (!inviteBubbleOpenRef.current || inviteRequestRef.current !== requestId) return;
      setInviteBubble(next);
      clearInviteBubbleTimer();
      inviteBubbleTimerRef.current = window.setTimeout(() => {
        inviteBubbleTimerRef.current = null;
        closeInviteBubble();
      }, PAGE_PET_INVITE_BUBBLE_MS);
    })();
  }, [clearInviteBubbleTimer, closeInviteBubble, playState]);

  const handleContextMenu = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (dismissTimerRef.current !== null) return;

    closeInviteBubble();
    hoverRef.current = false;
    hoverNextAtRef.current = 0;
    hoverUntilRef.current = 0;
    setLeaving(true);
    dismissTimerRef.current = window.setTimeout(() => {
      dismissTimerRef.current = null;
      setPetHidden(true);
    }, DISMISS_MS);
  }, [closeInviteBubble, setPetHidden]);

  if (smallScreen) return null;

  return (
    <div className="page-pet-layer">
      <div
        ref={wrapperRef}
        className={`page-pet${visible ? ' page-pet--visible' : ''}${leaving ? ' page-pet--leaving' : ''}`}
      >
        <div ref={hostRef} className="page-pet__art" aria-hidden="true" />
        {inviteBubble && (
          <div
            className={`page-pet__bubble${inviteBubble.kind === 'code' ? ' page-pet__bubble--code' : ''}`}
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {inviteBubbleMessage(inviteBubble)}
          </div>
        )}
        <Tooltip content={PAGE_PET_HIT_HINT} placement="top" disabled={inviteBubble !== null}>
          <div
            className="page-pet__hit"
            onPointerEnter={handlePointerEnter}
            onPointerLeave={handlePointerLeave}
            onClick={handleClick}
            onContextMenu={handleContextMenu}
          />
        </Tooltip>
      </div>
    </div>
  );
};

export default PagePetLayer;
