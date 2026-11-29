/**
 * Bravura 字体加载状态。
 *
 * - `loading`：尚未确认，先按正常字形渲染（字体通常已随样式加载）。
 * - `ready`：字体可用。
 * - `failed`：字体不可用，组件切换到内置几何降级图形。
 */
export type BravuraFontStatus = 'loading' | 'ready' | 'failed';

const FONT_FAMILY = 'Bravura';
const FONT_SIZE = '16px';
/** 用四分音符字形作为探测字符 */
const PROBE_TEXT = '\uE1D5';
const FONT_SPEC = `${FONT_SIZE} ${FONT_FAMILY}`;

let status: BravuraFontStatus = 'loading';
let loadPromise: Promise<void> | null = null;
const listeners = new Set<() => void>();

function updateStatus(next: BravuraFontStatus): void {
  if (status === next) return;
  status = next;
  listeners.forEach(listener => listener());
}

export function getBravuraFontStatus(): BravuraFontStatus {
  return status;
}

/**
 * 订阅字体状态变化，返回值用于取消订阅。
 *
 * 状态在模块级共享，多个 MusicSymbol 实例只会触发一次字体加载。
 */
export function subscribeBravuraFont(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * 加载并检查 Bravura 字体。
 *
 * 不支持 Font Loading API 的环境会直接视为可用，交给浏览器自身的
 * `@font-face` 回退逻辑处理，避免误判后显示几何降级图形。
 */
export function loadBravuraFont(): Promise<void> {
  if (loadPromise) return loadPromise;

  if (typeof document === 'undefined' || typeof document.fonts === 'undefined') {
    updateStatus('ready');
    loadPromise = Promise.resolve();
    return loadPromise;
  }

  loadPromise = document.fonts
    .load(FONT_SPEC, PROBE_TEXT)
    .then((faces) => {
      // 只有匹配到并成功加载的 @font-face 才算可用。
      // 不能用 document.fonts.check()：未知字体族在部分浏览器中也会返回 true。
      updateStatus(faces.length > 0 ? 'ready' : 'failed');
    })
    .catch(() => {
      updateStatus('failed');
    });

  return loadPromise;
}
