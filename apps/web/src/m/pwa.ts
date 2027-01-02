// ============================================================
// pwa.ts — M 站安装引导与独立窗口判定
// ============================================================

export interface MBeforeInstallPromptEvent extends Event {
  readonly prompt: () => Promise<void>;
  readonly userChoice: Promise<{ readonly outcome: 'accepted' | 'dismissed' }>;
}

export type MInstallPlatform = 'ios' | 'android' | 'other';
export type MInstallResult = 'accepted' | 'dismissed' | 'unavailable';

let deferredPrompt: MBeforeInstallPromptEvent | null = null;
let promptListenerAttached = false;
const promptListeners = new Set<() => void>();

function isBeforeInstallPromptEvent(event: Event): event is MBeforeInstallPromptEvent {
  const candidate = event as Partial<MBeforeInstallPromptEvent>;
  return typeof candidate.prompt === 'function' && 'userChoice' in candidate;
}

function notifyPromptListeners(): void {
  for (const listener of promptListeners) listener();
}

/** 在 M 站入口尽早挂载，捕获浏览器可安装提示；只注册一次。 */
export function initMInstallPrompt(): void {
  if (promptListenerAttached || typeof window === 'undefined') return;
  promptListenerAttached = true;
  window.addEventListener('beforeinstallprompt', event => {
    if (!isBeforeInstallPromptEvent(event)) return;
    event.preventDefault();
    deferredPrompt = event;
    notifyPromptListeners();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notifyPromptListeners();
  });
}

export function hasMInstallPrompt(): boolean {
  return deferredPrompt !== null;
}

export function subscribeMInstallPrompt(listener: () => void): () => void {
  promptListeners.add(listener);
  return () => promptListeners.delete(listener);
}

/** 仅测试使用：重置模块内保存的安装事件。 */
export function resetMInstallPromptForTest(): void {
  deferredPrompt = null;
  promptListenerAttached = false;
  promptListeners.clear();
}

export async function promptMInstall(): Promise<MInstallResult> {
  const event = deferredPrompt;
  if (!event) return 'unavailable';
  deferredPrompt = null;
  try {
    await event.prompt();
    const choice = await event.userChoice;
    return choice.outcome === 'accepted' ? 'accepted' : 'dismissed';
  } catch {
    return 'unavailable';
  } finally {
    notifyPromptListeners();
  }
}

/** 当前是否运行在已安装的主屏幕独立窗口中。 */
export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
  if (window.matchMedia?.('(display-mode: fullscreen)').matches) return true;
  const navigatorWithStandalone = window.navigator as Navigator & { readonly standalone?: boolean };
  return navigatorWithStandalone.standalone === true;
}

const IN_APP_BROWSER_PATTERN =
  /MicroMessenger|XHS|xiaohongshu|Weibo|Douyin|BytedanceWebview|NewsArticle|Instagram|FBAN|FBAV|Line\/|DingTalk|AlipayClient|Lark/i;

/** 判断是否运行在微信、小红书等内置浏览器中：这类环境通常没有添加到主屏幕入口。 */
export function isInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return IN_APP_BROWSER_PATTERN.test(navigator.userAgent ?? '');
}

/** 按 UA 粗略区分安装引导平台，仅用于展示操作步骤。 */
export function detectInstallPlatform(): MInstallPlatform {
  if (typeof navigator === 'undefined') return 'other';
  const userAgent = navigator.userAgent ?? '';
  const isIOSDevice = /iPad|iPhone|iPod/.test(userAgent);
  const isIPadDesktopMode = /Macintosh/.test(userAgent) && (navigator.maxTouchPoints ?? 0) > 1;
  if (isIOSDevice || isIPadDesktopMode) return 'ios';
  if (/Android/i.test(userAgent)) return 'android';
  return 'other';
}
