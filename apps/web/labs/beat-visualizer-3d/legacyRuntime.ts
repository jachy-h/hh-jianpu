/**
 * Chrome 61 / WebView 61 运行时补丁。
 *
 * three r187 的 GLTFLoader / WebGLRenderer 会直接使用 AbortController、
 * WeakRef 和 FinalizationRegistry；这些 API 晚于 Chrome 61。
 * 小工具的最小交付基线仍是 WebView 61，因此在任何场景代码执行前补齐
 * 最小可用实现。它们只保证构造和调用不抛异常，不改变业务语义。
 */

interface WeakRefLike<T extends object> {
  deref: () => T;
}

interface FinalizationRegistryLike {
  register: (target: object, heldValue?: unknown, unregisterToken?: object) => void;
  unregister: (unregisterToken: object) => void;
}

interface AbortSignalLike {
  aborted: boolean;
  onabort: ((this: AbortSignal, event: Event) => unknown) | null;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

interface AbortControllerLike {
  readonly signal: AbortSignalLike;
  abort: () => void;
}

const globalScope = window as unknown as {
  WeakRef?: new <T extends object>(target: T) => WeakRefLike<T>;
  FinalizationRegistry?: new <T>(cleanup: (heldValue: T) => void) => FinalizationRegistryLike;
  AbortController?: new () => AbortControllerLike;
  AbortSignal?: unknown;
};

if (typeof globalScope.WeakRef !== 'function') {
  class WeakRefPolyfill<T extends object> implements WeakRefLike<T> {
    constructor(private readonly target: T) {}

    deref(): T {
      // 小工具场景生命周期短，退回强引用只会延后回收，不会改变渲染结果。
      return this.target;
    }
  }
  globalScope.WeakRef = WeakRefPolyfill;
}

if (typeof globalScope.FinalizationRegistry !== 'function') {
  class FinalizationRegistryPolyfill implements FinalizationRegistryLike {
    register(): void {
      // 没有弱引用回收通知；场景与纹理仍由显式 dispose 释放。
    }

    unregister(): void {}
  }
  globalScope.FinalizationRegistry = FinalizationRegistryPolyfill;
}

if (typeof globalScope.AbortController !== 'function') {
  class AbortSignalPolyfill implements AbortSignalLike {
    aborted = false;
    onabort: ((this: AbortSignal, event: Event) => unknown) | null = null;
    private readonly listeners: Array<() => void> = [];

    addEventListener(type: string, listener: () => void): void {
      if (type === 'abort') this.listeners.push(listener);
    }

    removeEventListener(type: string, listener: () => void): void {
      if (type !== 'abort') return;
      const index = this.listeners.indexOf(listener);
      if (index >= 0) this.listeners.splice(index, 1);
    }

    emitAbort(): void {
      const event = new Event('abort');
      if (this.onabort) this.onabort.call(this as unknown as AbortSignal, event);
      this.listeners.slice().forEach((listener) => listener());
    }
  }

  class AbortControllerPolyfill implements AbortControllerLike {
    readonly signal = new AbortSignalPolyfill();

    abort(): void {
      if (this.signal.aborted) return;
      this.signal.aborted = true;
      (this.signal as AbortSignalPolyfill).emitAbort();
    }
  }

  globalScope.AbortController = AbortControllerPolyfill;
  globalScope.AbortSignal = AbortSignalPolyfill;
}
