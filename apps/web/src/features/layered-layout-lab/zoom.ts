import { LAYERED_ZOOM_CONFIG } from './config';
import { clamp } from './model';

export interface ZoomMetrics {
  readonly viewportWidth: number;
  readonly pxPerBeat: number;
  readonly visibleBeats: number;
  /** 固定时间线在视口内的横坐标（px）。 */
  readonly playheadX: number;
  /** 倒计时提示希望贴近的水平中心（px，避开视口两侧裁切）。 */
  readonly promptX: number;
}

/**
 * 计算 Zoom Strip 的缩放与固定时间线几何。
 * 目标每屏约 5 拍；窄屏保底 132px/拍，保证三十二分音符仍可辨认。
 */
export function resolveZoomMetrics(viewportWidth: number): ZoomMetrics {
  const width = Number.isFinite(viewportWidth) && viewportWidth > 0
    ? viewportWidth
    : LAYERED_ZOOM_CONFIG.defaultViewportWidth;
  const pxPerBeat = Math.round(clamp(
    width / LAYERED_ZOOM_CONFIG.visibleBeats,
    LAYERED_ZOOM_CONFIG.minPxPerBeat,
    LAYERED_ZOOM_CONFIG.maxPxPerBeat,
  ));
  const playheadX = width * LAYERED_ZOOM_CONFIG.playheadRatio;
  const padding = Math.min(LAYERED_ZOOM_CONFIG.promptCenterPadding, width / 2);
  return {
    viewportWidth: width,
    pxPerBeat,
    visibleBeats: width / pxPerBeat,
    playheadX,
    promptX: clamp(playheadX, padding, Math.max(padding, width - padding)),
  };
}

/** 时间线固定时，让 beat 落在固定时间线上所需的轨道平移量。 */
export function zoomTrackOffset(beat: number, pxPerBeat: number, playheadX: number): number {
  return playheadX - beat * pxPerBeat;
}
