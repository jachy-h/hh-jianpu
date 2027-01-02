// ============================================================
// mAccountState.ts — M 站社区账号状态缓存（跨页面复用与刷新时机控制）
// ============================================================
import {
  communityConfigured,
  getCommunityAccountProfileIfSignedIn,
  type CommunityAccountProfile,
} from '../services/communityScores';
import { getCommunityLoginEmail } from '../services/communityAccountEmail';
import { subscribeCommunityAccountChanged } from '../services/communityEvents';

export type MCommunityAccountStatus = 'loading' | 'ready' | 'error' | 'unavailable';

export interface MCommunityAccountState {
  readonly status: MCommunityAccountStatus;
  readonly profile: CommunityAccountProfile | null;
  readonly loginEmail: string | null;
}

/** 回到前台且缓存超过该时长后，才在后台静默刷新账号状态。 */
export const M_ACCOUNT_STALE_MS = 5 * 60 * 1000;

const INITIAL_STATE: MCommunityAccountState = {
  status: communityConfigured ? 'loading' : 'unavailable',
  profile: null,
  loginEmail: null,
};

const UNAVAILABLE_STATE: MCommunityAccountState = {
  status: 'unavailable',
  profile: null,
  loginEmail: null,
};

let state: MCommunityAccountState = INITIAL_STATE;
let lastLoadedAt = 0;
let inFlight: Promise<void> | null = null;
let queuedRequest: { readonly silent: boolean } | null = null;
let runtimeBound = false;
const listeners = new Set<() => void>();

function setState(next: MCommunityAccountState): void {
  if (state.status === next.status
      && state.profile === next.profile
      && state.loginEmail === next.loginEmail) return;
  state = next;
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // 单个订阅失败不影响其他界面读取账号状态。
    }
  });
}

async function fetchAccount(silent: boolean): Promise<void> {
  if (!silent && state.status !== 'ready') {
    setState({ ...state, status: 'loading' });
  }
  try {
    const [next, email] = await Promise.all([
      getCommunityAccountProfileIfSignedIn(),
      getCommunityLoginEmail(),
    ]);
    // 请求途中又收到新的刷新请求时丢弃旧结果，避免旧登录态覆盖新状态。
    if (queuedRequest) return;
    lastLoadedAt = Date.now();
    setState({
      status: 'ready',
      profile: next,
      loginEmail: next ? email : null,
    });
  } catch {
    if (queuedRequest) return;
    if (state.status !== 'ready') {
      setState({ status: 'error', profile: null, loginEmail: null });
    }
  }
}

function startAccountRequest(silent: boolean): Promise<void> {
  const request = fetchAccount(silent).finally(() => {
    if (inFlight === request) inFlight = null;
    const next = queuedRequest;
    queuedRequest = null;
    if (next) startAccountRequest(next.silent);
  });
  inFlight = request;
  return request;
}

async function requestAccount(silent: boolean): Promise<void> {
  if (!communityConfigured) {
    setState(UNAVAILABLE_STATE);
    return;
  }
  if (inFlight) {
    queuedRequest = {
      silent: queuedRequest ? queuedRequest.silent && silent : silent,
    };
  } else {
    startAccountRequest(silent);
  }
  let pending = inFlight;
  while (pending) {
    await pending;
    pending = inFlight;
  }
}

function bindAccountRuntime(): void {
  if (runtimeBound) return;
  runtimeBound = true;
  subscribeCommunityAccountChanged(() => {
    void refreshMCommunityAccount({ silent: true });
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refreshMCommunityAccountIfStale();
    });
  }
}

/** 订阅账号状态变化，供 useSyncExternalStore 使用。 */
export function subscribeMCommunityAccount(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 读取当前账号状态快照。 */
export function getMCommunityAccountState(): MCommunityAccountState {
  return state;
}

/** 首次进入或上次读取失败后触发加载；已就绪时直接复用缓存。 */
export function ensureMCommunityAccountLoaded(): void {
  bindAccountRuntime();
  if (!communityConfigured) {
    setState(UNAVAILABLE_STATE);
    return;
  }
  if ((state.status === 'loading' || state.status === 'error') && !inFlight) {
    void requestAccount(false);
  }
}

/** 强制刷新账号状态；已有就绪数据时保持界面现状，不切回 loading。 */
export function refreshMCommunityAccount(options?: { readonly silent?: boolean }): Promise<void> {
  bindAccountRuntime();
  return requestAccount(options?.silent ?? false);
}

/** 仅当缓存超过有效期时后台静默刷新，用于回到前台。 */
export function refreshMCommunityAccountIfStale(): void {
  if (!communityConfigured || lastLoadedAt === 0 || inFlight) return;
  if (Date.now() - lastLoadedAt < M_ACCOUNT_STALE_MS) return;
  void refreshMCommunityAccount({ silent: true });
}
