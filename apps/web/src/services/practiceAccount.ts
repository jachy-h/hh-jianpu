const OWNER_PREFIX = 'hh-jianpu-practice-owner:';
const LEGACY_OWNER_KEY = 'hh-jianpu-practice-legacy-owner';

interface PracticeAccount {
  readonly id: string;
  readonly signal: AbortSignal;
}

let account: PracticeAccount | null = null;
let abortController: AbortController | null = null;
const pendingOwners = new Map<string, string>();

export function getPracticeAccount(): PracticeAccount | null {
  return account;
}

export function setPracticeAccount(id: string | null): boolean {
  if ((account?.id ?? null) === id) return false;
  abortController?.abort();
  abortController = id ? new AbortController() : null;
  account = id && abortController ? { id, signal: abortController.signal } : null;
  return true;
}

export function cancelPracticeAccountRequests(): PracticeAccount | null {
  if (!account) return null;
  abortController?.abort();
  abortController = new AbortController();
  account = { id: account.id, signal: abortController.signal };
  return account;
}

/** 账号归属只写本机私有存储。目录和曲谱备份不带身份。 */
export function rememberPracticeAccount(sessionId: string): void {
  if (!account) return;
  pendingOwners.set(sessionId, account.id);
  try {
    localStorage.setItem(OWNER_PREFIX + sessionId, account.id);
    pendingOwners.delete(sessionId);
  } catch {
    // 保留本次运行中的归属，上传前重试写入。
  }
}

/** 调用方在浏览器锁内认领，保证同一本机记录只归属一个账号。 */
export function claimPracticeForAccount(sessionId: string, accountId: string): boolean {
  const key = OWNER_PREFIX + sessionId;
  const stored = localStorage.getItem(key);
  const owner = stored ?? pendingOwners.get(sessionId) ?? accountId;
  if (!stored) localStorage.setItem(key, owner);
  pendingOwners.delete(sessionId);
  return owner === accountId;
}

export function claimLegacyPracticeForAccount(accountId: string): boolean {
  const owner = localStorage.getItem(LEGACY_OWNER_KEY);
  if (owner !== null) return owner === accountId;
  localStorage.setItem(LEGACY_OWNER_KEY, accountId);
  return true;
}
