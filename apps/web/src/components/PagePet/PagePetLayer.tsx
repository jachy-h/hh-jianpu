import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { RUNNING_CAT_FRAMES, RUNNING_CAT_GEOMETRY } from '@hh-jianpu/score-view';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useStore } from '../../store/useStore';
import petPoses from './page-pet-poses.png';
import './page-pet.css';

// ============================================================
// 尺寸：猫爪锚点复用谱面播放指示的四帧黑猫，外加一面长条旗。
// ============================================================
const CAT_SCALE = 1.45;
const FRAME_W = RUNNING_CAT_GEOMETRY.frameWidth * CAT_SCALE;
const FRAME_H = RUNNING_CAT_GEOMETRY.frameHeight * CAT_SCALE;
const PAW_X = RUNNING_CAT_GEOMETRY.pawX * CAT_SCALE;
const PAW_Y = RUNNING_CAT_GEOMETRY.pawY * CAT_SCALE;
const LEFT_MARGIN = 8;
const TOP_MARGIN = 4;
const FLAG_LENGTH = 52;
const FLAG_HEIGHT = 18;
const BANNER_CAT_GAP = 2;
const PAW_POINT_X = LEFT_MARGIN + PAW_X;
const PAW_POINT_Y = TOP_MARGIN + FLAG_HEIGHT + BANNER_CAT_GAP + PAW_Y;
const CAT_TOP = PAW_POINT_Y - PAW_Y;
const CAT_BOTTOM = PAW_POINT_Y + (FRAME_H - PAW_Y);
const PET_W = Math.ceil(Math.max(LEFT_MARGIN + FRAME_W, PAW_POINT_X + 4) + 4);
const PET_H = Math.ceil(CAT_BOTTOM + 2);
const POLE_X_RIGHT = PAW_POINT_X;
const POLE_X_LEFT = PET_W - PAW_POINT_X;

// 从 public/black-cat.png 裁出的动作，按同一脚底基线放进等宽画格。
const POSE_FRAMES = { sit: 0, curious: 1, stretch: 2, yawn: 3, sleep: 4, star: 5, swat: 6 } as const;
const POSE_FRAME_W = 128;
const POSE_FRAME_H = 96;
const POSE_ATLAS_W = POSE_FRAME_W * Object.keys(POSE_FRAMES).length;
const POSE_W = 60;
const POSE_H = (POSE_W * POSE_FRAME_H) / POSE_FRAME_W;
const REST_STOPS = [
  { pose: 'sit', duration: 750 },
  { pose: 'stretch', duration: 1050 },
  { pose: 'yawn', duration: 1050 },
  { pose: 'sleep', duration: 1700 },
] as const;
const REACTION_MS = 1150;

// ============================================================
// 漫游：靠近屏幕下方时更大，越往上越小，速度随远近同步变化。
// ============================================================
const MIN_SCALE = 0.72;
const MAX_SCALE = 1;
const EDGE_MARGIN = 8;
const HEADER_GAP = 10;
const FIRST_APPEAR_MIN_MS = 10_000;
const FIRST_APPEAR_MAX_MS = 20_000;
const NEXT_APPEAR_MIN_MS = 26_000;
const NEXT_APPEAR_MAX_MS = 58_000;
const ENTRY_SPEED_MIN = 96;
const ENTRY_SPEED_MAX = 128;

type Direction = 1 | -1;
type VerticalMotion = -1 | 0 | 1;
type Easing = (t: number) => number;
type PetPose = keyof typeof POSE_FRAMES;
type RestStop = (typeof REST_STOPS)[number];
type ReactionPose = 'star' | 'swat';

interface Pose {
  readonly cx: number;
  readonly by: number;
  readonly scale: number;
}

interface Stage {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

interface Segment {
  readonly from: Pose;
  readonly to: Pose;
  readonly duration: number;
  readonly rest: RestStop | null;
  readonly easing: Easing;
}

type Motion =
  | { kind: 'session'; readonly segments: readonly Segment[]; index: number; elapsed: number; wait: number }
  | { kind: 'move'; readonly from: Pose; readonly to: Pose; readonly duration: number; readonly easing: Easing;
      readonly onDone: () => void; elapsed: number };

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
const lerp = (from: number, to: number, progress: number): number => from + (to - from) * progress;
const randomBetween = (min: number, max: number): number => min + Math.random() * (max - min);
const easeInOutSine: Easing = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
const easeInOutCubic: Easing = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeInOutQuad: Easing = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const easeOutCubic: Easing = (t) => 1 - (1 - t) ** 3;
const easeInCubic: Easing = (t) => t ** 3;
const SEGMENT_EASINGS: readonly Easing[] = [easeInOutSine, easeInOutCubic, easeInOutQuad];

const lerpPose = (from: Pose, to: Pose, progress: number): Pose => ({
  cx: lerp(from.cx, to.cx, progress),
  by: lerp(from.by, to.by, progress),
  scale: lerp(from.scale, to.scale, progress),
});

function scaleAt(by: number, stage: Stage): number {
  const minBy = stage.top + PET_H;
  const maxBy = Math.max(minBy, stage.bottom);
  const progress = maxBy <= minBy ? 1 : clamp((by - minBy) / (maxBy - minBy), 0, 1);
  return MIN_SCALE + (MAX_SCALE - MIN_SCALE) * progress;
}

/** 视口外的横向位置，保证整只宠物（含拖尾旗帜）都不可见。 */
function offscreenSidePose(by: number, scale: number, goLeft: boolean): Pose {
  const halfWidth = (PET_W * scale) / 2 + 6;
  return { cx: goLeft ? -halfWidth : window.innerWidth + halfWidth, by, scale };
}

/** 视口下方的位置，整只宠物都在屏幕外。 */
function offscreenBottomPose(cx: number, scale: number): Pose {
  return { cx, by: window.innerHeight + PET_H * scale + 6, scale };
}

/**
 * 舞台优先落在内容列的左右留白里；留白放不下时退回整页背景层，
 * 由内容层盖住宠物，仍然不会遮挡有效内容。
 */
function readStage(preferRight: boolean): Stage {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const header = document.querySelector<HTMLElement>('header');
  const headerBottom = header?.getBoundingClientRect().bottom ?? 0;
  const top = Math.max(headerBottom + HEADER_GAP, HEADER_GAP);
  const bottom = viewportHeight - EDGE_MARGIN;
  const content = document.querySelector<HTMLElement>('[data-page-pet-content]');
  const contentRect = content?.getBoundingClientRect();

  if (contentRect) {
    const candidates: Stage[] = [];
    if (contentRect.left >= PET_W + 2) {
      candidates.push({ left: 0, right: contentRect.left - 2, top, bottom });
    }
    if (viewportWidth - contentRect.right >= PET_W + 2) {
      candidates.push({ left: contentRect.right + 2, right: viewportWidth, top, bottom });
    }
    if (candidates.length === 1) return candidates[0];
    if (candidates.length > 1) return candidates[preferRight ? 1 : 0];
  }

  return { left: EDGE_MARGIN, right: viewportWidth - EDGE_MARGIN, top, bottom };
}

/** 在舞台里生成 3~4 个高低交错的目标点，保证上下和左右都有移动。 */
function planTargets(stage: Stage): Pose[] {
  const byMin = stage.top + PET_H;
  const byMax = Math.max(byMin, stage.bottom);
  const cxMin = stage.left + PET_W / 2;
  const cxMax = Math.max(cxMin, stage.right - PET_W / 2);
  const count = 3 + (Math.random() < 0.5 ? 0 : 1);
  const targets: Pose[] = [];

  for (let index = 0; index < count; index += 1) {
    const high = index % 2 === 1;
    const fromY = high ? 0.06 : 0.5;
    const toY = high ? 0.36 : 0.9;
    const by = byMin + (byMax - byMin) * randomBetween(fromY, toY);
    const bias = index % 2 === 0 ? 0.16 : 0.84;
    const cx = cxMin + (cxMax - cxMin) * clamp(bias + randomBetween(-0.16, 0.16), 0, 1);
    targets.push({ cx, by, scale: scaleAt(by, stage) });
  }

  return targets;
}

function buildSegments(stage: Stage, poses: readonly Pose[]): Segment[] {
  const viewportHeight = window.innerHeight;
  const segments: Segment[] = [];

  for (let index = 1; index < poses.length; index += 1) {
    const from = poses[index - 1];
    const to = poses[index];
    const distance = Math.hypot(to.cx - from.cx, to.by - from.by);
    const entering = from.by > viewportHeight + 1;
    const exitHalfWidth = (PET_W * to.scale) / 2;
    const leaving = to.by > viewportHeight + 1
      || to.cx < -exitHalfWidth - 2
      || to.cx > window.innerWidth + exitHalfWidth + 2;
    const appearing = !entering && from.by < stage.top + PET_H * 0.5;
    const avgScale = Math.max((from.scale + to.scale) / 2, 0.6);
    const speed = entering
      ? randomBetween(ENTRY_SPEED_MIN, ENTRY_SPEED_MAX)
      : leaving
        ? randomBetween(120, 160)
        : appearing
          ? randomBetween(84, 112)
          : randomBetween(54, 74) * avgScale;
    const duration = clamp(
      (distance / speed) * 1000,
      entering ? 1400 : leaving ? 600 : 650,
      leaving ? 2200 : 4000,
    );
    const easing = leaving ? easeInCubic : entering || appearing ? easeOutCubic
      : SEGMENT_EASINGS[Math.floor(Math.random() * SEGMENT_EASINGS.length)];
    const rest = leaving ? null : REST_STOPS[(index - 1) % REST_STOPS.length];
    segments.push({ from, to, duration, easing, rest });
  }

  return segments;
}

interface PagePetBannerProps {
  readonly poleX: number;
  readonly trailDirection: Direction;
  readonly verticalMotion: VerticalMotion;
  readonly frozen: boolean;
}

/**
 * 长条旗：旗面挂在猫爪前侧的旗杆上，向移动的反方向拖在猫头顶后方；
 * 正弦波的波峰继续朝拖尾方向传播，上下移动时旗尾再反向抬起/垂下。
 * 文字沿从左到右的 textPath 排列，左右拖尾时都不会倒置。
 */
const PagePetBanner: React.FC<PagePetBannerProps> = ({ poleX, trailDirection, verticalMotion, frozen }) => {
  const rawId = useId();
  const textPathId = `page-pet-banner-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const bannerRef = useRef<SVGPathElement>(null);
  const textPathRef = useRef<SVGPathElement>(null);
  const phaseRef = useRef(0);
  const verticalDragRef = useRef(0);
  const frozenRef = useRef(frozen);
  const verticalRef = useRef(verticalMotion);
  frozenRef.current = frozen;
  verticalRef.current = verticalMotion;

  useEffect(() => {
    let raf = 0;
    let last = 0;

    const draw = (now: number) => {
      const delta = last === 0 ? 16 : Math.min(now - last, 64);
      last = now;
      if (!frozenRef.current) {
        phaseRef.current += (delta / 1000) * 3.1;
        const smoothing = Math.min(1, delta / 180);
        // 上下移动时旗尾向反方向抬起/垂下。
        const targetVerticalDrag = -verticalRef.current * 2.6;
        verticalDragRef.current += (targetVerticalDrag - verticalDragRef.current) * smoothing;
      }

      const phase = phaseRef.current;
      const amplitude = 3.4;
      const verticalDrag = verticalDragRef.current;
      const samples = 16;
      const topPoints: Array<[number, number]> = [];
      const bottomPoints: Array<[number, number]> = [];

      for (let index = 0; index <= samples; index += 1) {
        const progress = index / samples;
        const envelope = progress * progress;
        const x = trailDirection === 1 ? poleX + progress * FLAG_LENGTH : poleX - progress * FLAG_LENGTH;
        const wave = Math.sin(phase - progress * Math.PI * 2 * 1.25) * amplitude * envelope;
        const twist = Math.cos(phase * 0.83 - progress * Math.PI * 2 * 0.78) * 0.8 * envelope;
        topPoints.push([x, TOP_MARGIN + wave + twist + verticalDrag * envelope]);
        bottomPoints.push([x, TOP_MARGIN + FLAG_HEIGHT + wave - twist + verticalDrag * envelope]);
      }

      const freeX = trailDirection === 1 ? poleX + FLAG_LENGTH : poleX - FLAG_LENGTH;
      const notchX = trailDirection === 1 ? freeX - 7 : freeX + 7;
      const notchY = TOP_MARGIN + FLAG_HEIGHT / 2 + verticalDrag;
      const topPath = topPoints.map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`).join(' ');
      const bottomPath = [...bottomPoints].reverse().map(([x, y]) => `L ${x.toFixed(2)} ${y.toFixed(2)}`).join(' ');
      bannerRef.current?.setAttribute('d', `${topPath} L ${notchX.toFixed(2)} ${notchY.toFixed(2)} ${bottomPath} Z`);

      // 文字基线单独从左向右采样，旗面朝左拖尾时文字仍然正着读。
      const textInset = 6;
      const textStartX = trailDirection === 1 ? poleX + textInset : poleX - FLAG_LENGTH + textInset;
      const textEndX = trailDirection === 1 ? poleX + FLAG_LENGTH - textInset : poleX - textInset;
      const textSamples = 12;
      const baseline: string[] = [];
      for (let index = 0; index <= textSamples; index += 1) {
        const x = lerp(textStartX, textEndX, index / textSamples);
        const progress = trailDirection === 1 ? (x - poleX) / FLAG_LENGTH : (poleX - x) / FLAG_LENGTH;
        const envelope = progress * progress;
        const wave = Math.sin(phase - progress * Math.PI * 2 * 1.25) * amplitude * envelope;
        const y = TOP_MARGIN + FLAG_HEIGHT * 0.7 + wave * 0.9 + verticalDrag * envelope;
        baseline.push(`${index === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`);
      }
      textPathRef.current?.setAttribute('d', baseline.join(' '));

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [trailDirection, poleX]);

  return (
    <>
      <defs>
        <path ref={textPathRef} id={textPathId} />
      </defs>
      <line x1={poleX} x2={poleX} y1={TOP_MARGIN - 2} y2={CAT_BOTTOM + 1}
        stroke="#3b3631" strokeWidth={2} strokeLinecap="round" />
      <circle cx={poleX} cy={TOP_MARGIN - 2} r={2.2} fill="#f6c945" stroke="#3b3631" strokeWidth={1.2} />
      <path ref={bannerRef} fill="#f6c945" stroke="#3b3631" strokeWidth={1.4} strokeLinejoin="round" />
      <text fill="#241f1a" fontSize={12} fontWeight={700} letterSpacing={1}
        style={{ fontFamily: '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif' }}>
        <textPath href={`#${textPathId}`} startOffset="50%" textAnchor="middle">喵</textPath>
      </text>
    </>
  );
};

interface PagePetArtProps {
  readonly direction: Direction;
  readonly pose: PetPose | 'run';
  readonly verticalMotion: VerticalMotion;
  readonly frozen: boolean;
}

const PagePetArt: React.FC<PagePetArtProps> = ({ direction, pose, verticalMotion, frozen }) => {
  const poleX = direction === 1 ? POLE_X_RIGHT : POLE_X_LEFT;
  // 旗面拖在猫的前进反方向，也就是猫爪所在一侧的后方。
  const trailDirection: Direction = direction === 1 ? -1 : 1;
  return (
    <svg className="page-pet__art" width={PET_W} height={PET_H} viewBox={`0 0 ${PET_W} ${PET_H}`} aria-hidden="true">
      {pose === 'run' && (
        <PagePetBanner poleX={poleX} trailDirection={trailDirection} verticalMotion={verticalMotion} frozen={frozen} />
      )}
      <g transform={direction === -1 ? `translate(${PET_W} 0) scale(-1 1)` : undefined}>
        {pose === 'run' ? RUNNING_CAT_FRAMES.map((frame, index) => (
          <image key={frame} href={frame} x={LEFT_MARGIN} y={CAT_TOP} width={FRAME_W} height={FRAME_H}
            className={`page-pet__frame page-pet__frame--${index}`}
            style={{ animationPlayState: frozen ? 'paused' : 'running' }} />
        )) : (
          <g className={`page-pet__pose page-pet__pose--${pose}`} key={pose}>
            <svg x={(PET_W - POSE_W) / 2} y={PET_H - POSE_H} width={POSE_W} height={POSE_H}
              viewBox={`${POSE_FRAMES[pose] * POSE_FRAME_W} 0 ${POSE_FRAME_W} ${POSE_FRAME_H}`} overflow="hidden">
              <image href={petPoses} width={POSE_ATLAS_W} height={POSE_FRAME_H} />
            </svg>
          </g>
        )}
      </g>
    </svg>
  );
};

/** 住在「我的谱子」列表页的小黑猫：推着长条旗在内容后面按透视远近漫游。 */
const PagePetLayer: React.FC = () => {
  const hidden = useStore((state) => state.pagePetHidden);
  const setPetHidden = useStore((state) => state.setPagePetHidden);
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [walking, setWalking] = useState(false);
  const [dismissing, setDismissing] = useState(false);
  const [restPose, setRestPose] = useState<RestStop['pose']>('sit');
  const [reaction, setReaction] = useState<ReactionPose | null>(null);
  const [direction, setDirection] = useState<Direction>(1);
  const [verticalMotion, setVerticalMotion] = useState<VerticalMotion>(0);
  const layerRef = useRef<HTMLDivElement>(null);
  const layerTopRef = useRef(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const motionRef = useRef<Motion | null>(null);
  const poseRef = useRef<Pose>({ cx: 0, by: 0, scale: 1 });
  const hoveredRef = useRef(false);
  const reactionTimerRef = useRef<number | null>(null);
  const hiddenRef = useRef(hidden);
  const previousHiddenRef = useRef(hidden);
  const preferRightRef = useRef(false);
  const dragRef = useRef<{
    readonly pointerId: number;
    readonly offsetX: number;
    readonly offsetY: number;
    readonly startX: number;
    readonly startY: number;
    readonly stage: Stage;
    moved: boolean;
  } | null>(null);
  const startSessionRef = useRef<(from?: Pose, keepSide?: boolean, respectHover?: boolean) => void>(() => undefined);

  hiddenRef.current = hidden;

  const updateHover = useCallback((over: boolean) => {
    hoveredRef.current = over;
    setHovered(over);
  }, []);

  const isMotionPaused = useCallback(() =>
    hoveredRef.current || dragRef.current !== null || reactionTimerRef.current !== null, []);

  const clearReactionTimer = useCallback(() => {
    if (reactionTimerRef.current !== null) window.clearTimeout(reactionTimerRef.current);
    reactionTimerRef.current = null;
  }, []);

  const reactWith = useCallback((pose: ReactionPose) => {
    clearReactionTimer();
    setReaction(pose);
    reactionTimerRef.current = window.setTimeout(() => {
      reactionTimerRef.current = null;
      setReaction(null);
    }, REACTION_MS);
  }, [clearReactionTimer]);

  const applyPose = useCallback((pose: Pose) => {
    poseRef.current = pose;
    if (wrapperRef.current) {
      wrapperRef.current.style.transform = `translate3d(${pose.cx - PET_W / 2}px, ${pose.by - layerTopRef.current - PET_H}px, 0) scale(${pose.scale})`;
    }
  }, []);

  useEffect(() => {
    const layer = layerRef.current;
    const scrollArea = layer?.parentElement;
    if (!layer || !scrollArea) return;
    const syncStage = () => {
      layerTopRef.current = scrollArea.getBoundingClientRect().top;
      layer.style.setProperty('--page-pet-stage-height', `${scrollArea.clientHeight}px`);
      applyPose(poseRef.current);
    };
    syncStage();
    const observer = new ResizeObserver(syncStage);
    observer.observe(scrollArea);
    return () => observer.disconnect();
  }, [applyPose]);

  const clearMotion = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    motionRef.current = null;
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const scheduleNext = useCallback((min = NEXT_APPEAR_MIN_MS, max = NEXT_APPEAR_MAX_MS) => {
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (hiddenRef.current) return;
      startSessionRef.current?.();
    }, randomBetween(min, max));
  }, [clearTimer]);

  const finishSession = useCallback(() => {
    clearMotion();
    setVisible(false);
    setWalking(false);
    updateHover(false);
    setVerticalMotion(0);
    scheduleNext();
  }, [clearMotion, scheduleNext, updateHover]);

  const runSession = useCallback((segments: readonly Segment[]) => {
    if (segments.length === 0) {
      setVisible(false);
      scheduleNext();
      return;
    }

    const motion: Motion = { kind: 'session', segments, index: 0, elapsed: 0, wait: 0 };
    motionRef.current = motion;
    let last = 0;

    const beginSegment = (segment: Segment) => {
      const dx = segment.to.cx - segment.from.cx;
      const dy = segment.to.by - segment.from.by;
      if (Math.abs(dx) > 3) setDirection(dx >= 0 ? 1 : -1);
      setVerticalMotion(Math.abs(dy) > 4 ? (dy > 0 ? 1 : -1) : 0);
      setWalking(true);
    };

    beginSegment(segments[0]);

    const step = (now: number) => {
      if (motionRef.current !== motion) return;
      if (last === 0) last = now;
      const delta = Math.min(now - last, 64);
      last = now;

      if (!isMotionPaused() && !document.hidden) {
        if (motion.wait > 0) {
          motion.wait -= delta;
          if (motion.wait <= 0) {
            motion.wait = 0;
            motion.index += 1;
            motion.elapsed = 0;
            if (motion.index >= motion.segments.length) {
              finishSession();
              return;
            }
            beginSegment(motion.segments[motion.index]);
          }
        } else {
          const segment = motion.segments[motion.index];
          motion.elapsed += delta;
          const progress = Math.min(1, motion.elapsed / segment.duration);
          applyPose(lerpPose(segment.from, segment.to, segment.easing(progress)));
          if (progress >= 1) {
            if (segment.rest) {
              motion.wait = segment.rest.duration;
              setRestPose(segment.rest.pose);
              setWalking(false);
              setVerticalMotion(0);
            } else {
              motion.index += 1;
              motion.elapsed = 0;
              if (motion.index >= motion.segments.length) {
                finishSession();
                return;
              }
              beginSegment(motion.segments[motion.index]);
            }
          }
        }
      }

      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  }, [applyPose, finishSession, isMotionPaused, scheduleNext]);

  const startSession = useCallback((from?: Pose, keepSide = false, respectHover = false) => {
    if (hiddenRef.current) return;
    clearMotion();
    clearTimer();

    const preferRight = keepSide ? preferRightRef.current : !preferRightRef.current;
    if (!keepSide) preferRightRef.current = preferRight;
    const stage = readStage(preferRight);
    const targets = planTargets(stage);
    const entry: Pose = from ?? offscreenBottomPose(targets[0].cx, MAX_SCALE);
    const lastTarget = targets[targets.length - 1];
    const exit = offscreenSidePose(lastTarget.by, lastTarget.scale, lastTarget.cx <= window.innerWidth / 2);
    const segments = buildSegments(stage, [entry, ...targets, exit]);
    const inputDirection: Direction = stage.left + PET_W / 2 > window.innerWidth / 2 ? -1 : 1;

    setDirection(inputDirection);
    if (!respectHover) updateHover(false);
    setVisible(true);
    setWalking(true);
    applyPose(entry);
    runSession(segments);
  }, [applyPose, clearMotion, clearTimer, runSession, updateHover]);

  startSessionRef.current = startSession;

  const runMove = useCallback((from: Pose, to: Pose, duration: number, easing: Easing, onDone: () => void,
    ignorePause = false) => {
    clearMotion();
    clearTimer();
    const motion: Motion = { kind: 'move', from, to, duration, easing, elapsed: 0, onDone };
    motionRef.current = motion;
    const dx = to.cx - from.cx;
    const dy = to.by - from.by;
    if (Math.abs(dx) > 3) setDirection(dx >= 0 ? 1 : -1);
    setVerticalMotion(Math.abs(dy) > 4 ? (dy > 0 ? 1 : -1) : 0);
    setWalking(true);
    applyPose(from);
    let last = 0;

    const step = (now: number) => {
      if (motionRef.current !== motion) return;
      if (last === 0) last = now;
      const delta = Math.min(now - last, 64);
      last = now;
      if ((ignorePause || !isMotionPaused()) && !document.hidden) motion.elapsed += delta;
      const progress = Math.min(1, motion.elapsed / duration);
      applyPose(lerpPose(from, to, easing(progress)));
      if (progress >= 1) {
        motionRef.current = null;
        rafRef.current = null;
        setWalking(false);
        onDone();
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  }, [applyPose, clearMotion, clearTimer, isMotionPaused]);

  const enterParked = useCallback(() => {
    clearMotion();
    clearTimer();
    const stage = readStage(preferRightRef.current);
    const byMin = stage.top + PET_H;
    const byMax = Math.max(byMin, stage.bottom);
    const by = byMin + (byMax - byMin) * 0.68;
    const cxMin = stage.left + PET_W / 2;
    const cxMax = Math.max(cxMin, stage.right - PET_W / 2);
    const target: Pose = { cx: (cxMin + cxMax) / 2, by, scale: scaleAt(by, stage) };
    updateHover(false);
    setWalking(false);
    setRestPose('sit');
    setVerticalMotion(0);
    setVisible(true);
    applyPose(target);
  }, [applyPose, clearMotion, clearTimer, updateHover]);

  const appearFromLogo = useCallback(() => {
    // Logo 在左上角，唤回后从左侧屏幕外进入，避免凭空出现在页面中间。
    const stage = readStage(false);
    preferRightRef.current = false;
    const targets = planTargets(stage);
    const target = targets[0];

    if (reduceMotion) {
      enterParked();
      return;
    }

    const entry = offscreenSidePose(target.by, target.scale, true);
    updateHover(false);
    setVisible(true);
    applyPose(entry);
    runMove(entry, target, 720, easeOutCubic, () => {
      startSessionRef.current?.(target, true);
    });
  }, [applyPose, enterParked, reduceMotion, runMove, updateHover]);

  const hidePetAway = useCallback(() => {
    if (!visible || reduceMotion) {
      setPetHidden(true);
      return;
    }
    setDismissing(true);
    updateHover(false);
    clearReactionTimer();
    setReaction(null);

    const pose = poseRef.current;
    const goLeft = pose.cx <= window.innerWidth / 2;
    const exit = offscreenSidePose(pose.by, pose.scale, goLeft);
    const duration = clamp((Math.abs(exit.cx - pose.cx) / 180) * 1000, 450, 1200);
    runMove(pose, exit, duration, easeInCubic, () => {
      setVisible(false);
      setWalking(false);
      setPetHidden(true);
    }, true);
  }, [clearReactionTimer, reduceMotion, runMove, setPetHidden, updateHover, visible]);

  // 显隐状态与减少动态效果设置共同决定宠物接下来做什么。
  useEffect(() => {
    const cameFromHidden = previousHiddenRef.current && !hidden;
    previousHiddenRef.current = hidden;
    clearMotion();
    clearTimer();
    const cleanup = () => {
      clearMotion();
      clearTimer();
      clearReactionTimer();
    };
    dragRef.current = null;
    setDragging(false);
    setDismissing(false);
    setReaction(null);
    updateHover(false);

    if (hidden) {
      setVisible(false);
      setWalking(false);
      return cleanup;
    }

    if (reduceMotion) {
      setWalking(false);
      if (cameFromHidden) enterParked();
      else timerRef.current = window.setTimeout(enterParked, 3800);
      return cleanup;
    }

    if (cameFromHidden) {
      appearFromLogo();
      return cleanup;
    }

    setVisible(false);
    setWalking(false);
    scheduleNext(FIRST_APPEAR_MIN_MS, FIRST_APPEAR_MAX_MS);

    return cleanup;
  }, [appearFromLogo, clearMotion, clearReactionTimer, clearTimer, enterParked, hidden, reduceMotion, scheduleNext, updateHover]);

  // 首次出现前预加载跑动帧和动作图。
  useEffect(() => {
    if (hidden) return;
    const timer = window.setTimeout(() => {
      for (const src of [...RUNNING_CAT_FRAMES, petPoses]) {
        const image = new Image();
        image.src = src;
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [hidden]);

  const handlePointerEnter = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'touch') updateHover(true);
  }, [updateHover]);

  const handlePointerLeave = useCallback(() => {
    updateHover(false);
  }, [updateHover]);

  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || dragRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    const preferRight = poseRef.current.cx > window.innerWidth / 2;
    preferRightRef.current = preferRight;
    dragRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - poseRef.current.cx,
      offsetY: event.clientY - poseRef.current.by,
      startX: event.clientX,
      startY: event.clientY,
      stage: readStage(preferRight),
      moved: false,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // 某些合成事件或旧浏览器没有可捕获的指针，拖动仍可通过元素上的 pointermove 继续。
    }
  }, []);

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.moved) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 4) return;
      drag.moved = true;
      clearMotion();
      clearTimer();
      clearReactionTimer();
      setReaction(null);
      setWalking(false);
      setDragging(true);
    }
    event.preventDefault();
    const { stage } = drag;
    const by = clamp(event.clientY - drag.offsetY, stage.top + PET_H + 4, stage.bottom);
    const scale = scaleAt(by, stage);
    const halfWidth = (PET_W * scale) / 2 + 2;
    const minCx = stage.left + halfWidth;
    const maxCx = Math.max(minCx, stage.right - halfWidth);
    const cx = clamp(event.clientX - drag.offsetX, minCx, maxCx);
    const dx = cx - poseRef.current.cx;
    const dy = by - poseRef.current.by;
    if (Math.abs(dx) > 1.5) setDirection(dx >= 0 ? 1 : -1);
    setVerticalMotion(Math.abs(dy) > 1.5 ? (dy > 0 ? 1 : -1) : 0);
    applyPose({ cx, by, scale });
  }, [applyPose, clearMotion, clearReactionTimer, clearTimer]);

  const finishDragging = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // 忽略已释放或不可释放的指针。
      }
    }
    const released = event.type === 'pointerup';
    const over = event.currentTarget.contains(document.elementFromPoint(event.clientX, event.clientY));
    updateHover(released && event.pointerType !== 'touch' && over);

    if (!drag.moved) {
      if (released && over) reactWith('star');
      return;
    }
    setDragging(false);
    setRestPose('sit');
    if (released) reactWith('swat');
    clearTimer();
    if (reduceMotion) return;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (hiddenRef.current) return;
      const pose = poseRef.current;
      preferRightRef.current = pose.cx > window.innerWidth / 2;
      startSessionRef.current?.(pose, true, true);
    }, 1800);
  }, [clearTimer, reactWith, reduceMotion, updateHover]);

  const handleContextMenu = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!dragRef.current) hidePetAway();
  }, [hidePetAway]);

  const artPose = dragging ? 'run' : reaction ?? (hovered ? 'curious' : walking ? 'run' : restPose);

  return (
    <div className="page-pet-layer" ref={layerRef} aria-hidden="true">
      <div
        ref={wrapperRef}
        className={`page-pet${visible ? ' page-pet--visible' : ''}`}
        style={{ width: PET_W, height: PET_H }}
      >
        <div
          className={`page-pet__hit${visible && !dismissing ? ' page-pet__hit--active' : ''}${dragging ? ' page-pet__hit--dragging' : ''}`}
          title="点我、拖动我，或右键让我躲起来"
          onPointerEnter={handlePointerEnter}
          onPointerLeave={handlePointerLeave}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDragging}
          onPointerCancel={finishDragging}
          onLostPointerCapture={finishDragging}
          onContextMenu={handleContextMenu}
        >
          {visible && (
            <PagePetArt direction={direction} pose={artPose} verticalMotion={verticalMotion} frozen={reduceMotion} />
          )}
        </div>
      </div>
    </div>
  );
};

export default PagePetLayer;
