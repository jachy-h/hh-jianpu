const OWNER_PREFIX = 'hh-jianpu-practice-owner:';
const LEGACY_OWNER_KEY = 'hh-jianpu-practice-legacy-owner';
const LEGACY_CLAIM_KEY = 'hh-jianpu-practice-legacy-claim';
const PENDING_AUTH_SESSIONS_KEY = 'hh-jianpu-practice-pending-auth-sessions';
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface PracticeAccount {
  readonly id: string;
  readonly signal: AbortSignal;
}

export interface PracticeLegacyClaim {
  readonly accountId: string;
  /** 确认时预览过的旧版每日次数快照；旧版本迁移只有归属时缺省，按当前本机旧记录读取。 */
  readonly days?: Readonly<Record<string, number>>;
}

let account: PracticeAccount | null = null;
let abortController: AbortController | null = null;
/** 社区登录状态恢复期间先暂存练习归属，身份确定后再写入或保留为游客记录。 */
let authResolution: 'unknown' | 'resolved' = 'resolved';
const pendingOwners = new Map<string, string>();
const pendingAuthSessions = new Set<string>();
const accountListeners = new Set<(account: PracticeAccount | null) => void>();

function loadPendingAuthSessions(): void {
  if (pendingAuthSessions.size > 0) return;
  try {
    const raw = localStorage.getItem(PENDING_AUTH_SESSIONS_KEY);
    if (!raw) return;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    for (const item of parsed) {
      if (typeof item === 'string' && item.length > 0 && item.length <= 160) pendingAuthSessions.add(item);
    }
  } catch {
    // 本地存储不可用时只保留本次运行中的暂存列表。
  }
}

function persistPendingAuthSessions(): void {
  try {
    if (pendingAuthSessions.size === 0) {
      localStorage.removeItem(PENDING_AUTH_SESSIONS_KEY);
    } else {
      localStorage.setItem(PENDING_AUTH_SESSIONS_KEY, JSON.stringify([...pendingAuthSessions]));
    }
  } catch {
    // 写入失败时仍保留内存列表，待身份确定后再尝试写入归属。
  }
}

function flushPendingAuthSessions(accountId: string): void {
  if (pendingAuthSessions.size === 0) return;
  loadPendingAuthSessions();
  for (const sessionId of pendingAuthSessions) {
    assignOwner(sessionId, accountId);
  }
  pendingAuthSessions.clear();
  persistPendingAuthSessions();
}

function assignOwner(sessionId: string, accountId: string): boolean {
  pendingOwners.set(sessionId, accountId);
  try {
    localStorage.setItem(OWNER_PREFIX + sessionId, accountId);
    pendingOwners.delete(sessionId);
    return true;
  } catch {
    return false;
  }
}

function resolveAuthResolution(id: string | null): void {
  if (authResolution === 'resolved') return;
  authResolution = 'resolved';
  if (id) {
    flushPendingAuthSessions(id);
  } else if (pendingAuthSessions.size > 0) {
    pendingAuthSessions.clear();
    persistPendingAuthSessions();
  }
}

/** 开始监听登录状态时调用：身份事件返回前，新练习只在本机暂存归属。 */
export function beginPracticeAuthRestore(): void {
  if (authResolution === 'unknown') return;
  authResolution = 'unknown';
  loadPendingAuthSessions();
}

/** 登录状态恢复失败或无需监听时回退为已确定，避免新练习一直等待身份。 */
export function finishPracticeAuthRestore(): void {
  resolveAuthResolution(account?.id ?? null);
}

export function getPracticeAccount(): PracticeAccount | null {
  return account;
}

export function subscribePracticeAccount(listener: (account: PracticeAccount | null) => void): () => void {
  accountListeners.add(listener);
  return () => accountListeners.delete(listener);
}

export function setPracticeAccount(id: string | null): boolean {
  resolveAuthResolution(id);
  if ((account?.id ?? null) === id) return false;
  abortController?.abort();
  abortController = id ? new AbortController() : null;
  account = id && abortController ? { id, signal: abortController.signal } : null;
  if (id) flushPendingAuthSessions(id);
  const current = account;
  accountListeners.forEach(listener => {
    try {
      listener(current);
    } catch {
      // 单个界面订阅失败不影响账号切换。
    }
  });
  return true;
}

export function cancelPracticeAccountRequests(): PracticeAccount | null {
  if (!account) return null;
  abortController?.abort();
  abortController = new AbortController();
  account = { id: account.id, signal: abortController.signal };
  return account;
}

function readOwner(sessionId: string): string | null {
  try {
    return localStorage.getItem(OWNER_PREFIX + sessionId);
  } catch {
    return pendingOwners.get(sessionId) ?? null;
  }
}

/** 读取本机会话的账号归属；null 表示游客或尚未确认合并的未归属记录。 */
export function getPracticeSessionOwner(sessionId: string): string | null {
  return readOwner(sessionId) ?? pendingOwners.get(sessionId) ?? null;
}

/** 新练习起播时立即归属当前账号；登录恢复期间暂存，离线时保留待写入归属。 */
export function rememberPracticeAccount(sessionId: string, accountId = account?.id): void {
  if (accountId) {
    assignOwner(sessionId, accountId);
    return;
  }
  if (authResolution !== 'unknown') return;
  loadPendingAuthSessions();
  pendingAuthSessions.add(sessionId);
  persistPendingAuthSessions();
}

/** 服务端确认认领后再把本机会话归属写入持久存储。 */
export function assignPracticeSessionOwner(sessionId: string, accountId: string): boolean {
  return assignOwner(sessionId, accountId);
}

/**
 * 兼容旧调用：只在会话已归属该账号时返回 true，不再自动认领未归属历史。
 * 未归属历史必须先经用户确认并由服务端核对归属。
 */
export function claimPracticeForAccount(sessionId: string, accountId: string): boolean {
  return readOwner(sessionId) === accountId || pendingOwners.get(sessionId) === accountId;
}

function readLegacySnapshot(value: unknown): Record<string, number> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const days: Record<string, number> = {};
  for (const [key, rawCount] of Object.entries(value as Record<string, unknown>)) {
    if (!DATE_KEY_PATTERN.test(key)) continue;
    if (typeof rawCount !== 'number' || !Number.isFinite(rawCount) || rawCount <= 0) continue;
    days[key] = Math.floor(rawCount);
  }
  return days;
}

/** 读取旧版每日次数的归属与确认快照；兼容只写了归属键的旧版本。 */
export function getLegacyPracticeClaim(): PracticeLegacyClaim | null {
  try {
    const raw = localStorage.getItem(LEGACY_CLAIM_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const record = parsed as { accountId?: unknown; days?: unknown };
        if (typeof record.accountId === 'string' && record.accountId) {
          const days = readLegacySnapshot(record.days);
          return days ? { accountId: record.accountId, days } : { accountId: record.accountId };
        }
      }
    }
    const legacyOwner = localStorage.getItem(LEGACY_OWNER_KEY);
    return legacyOwner ? { accountId: legacyOwner } : null;
  } catch {
    return null;
  }
}

/** 确认把预览过的一批旧版每日次数合并到账号，并保存该批快照。 */
export function claimLegacyPracticeForAccount(
  accountId: string,
  previewDays?: Readonly<Record<string, number>>,
): boolean {
  const current = getLegacyPracticeClaim();
  if (current) return current.accountId === accountId;
  try {
    if (previewDays === undefined) {
      localStorage.setItem(LEGACY_OWNER_KEY, accountId);
      return true;
    }
    const days = readLegacySnapshot(previewDays) ?? {};
    localStorage.setItem(LEGACY_CLAIM_KEY, JSON.stringify({ accountId, days }));
    localStorage.setItem(LEGACY_OWNER_KEY, accountId);
    return true;
  } catch {
    return false;
  }
}

/** 读取指定账号已确认的旧版每日次数；旧版本只有归属时返回 null 表示按当前本机旧记录。 */
export function getLegacyPracticeDaysForAccount(
  accountId: string,
): Readonly<Record<string, number>> | null | undefined {
  const claim = getLegacyPracticeClaim();
  if (!claim || claim.accountId !== accountId) return undefined;
  return claim.days ?? null;
}

/** 放弃本机存储时清理本机归属元数据，不清除账号云端记录。 */
export function clearPracticeOwnership(): void {
  pendingOwners.clear();
  authResolution = 'resolved';
  pendingAuthSessions.clear();
  try {
    localStorage.removeItem(LEGACY_OWNER_KEY);
  } catch {
    // 忽略清理失败。
  }
  try {
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key) continue;
      if (key.startsWith(OWNER_PREFIX) || key === LEGACY_CLAIM_KEY || key === PENDING_AUTH_SESSIONS_KEY) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    // 忽略清理失败。
  }
}
