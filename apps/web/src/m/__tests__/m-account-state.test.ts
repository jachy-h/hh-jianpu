import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommunityAccountProfile } from '../../services/communityScores';

const mocks = vi.hoisted(() => ({
  configured: true,
  getProfile: vi.fn(),
  getEmail: vi.fn(),
  subscribeAccount: vi.fn(),
}));

vi.mock('../../services/communityScores', () => ({
  get communityConfigured() {
    return mocks.configured;
  },
  getCommunityAccountProfileIfSignedIn: (...args: unknown[]) => mocks.getProfile(...args),
}));

vi.mock('../../services/communityAccountEmail', () => ({
  getCommunityLoginEmail: (...args: unknown[]) => mocks.getEmail(...args),
}));

vi.mock('../../services/communityEvents', () => ({
  subscribeCommunityAccountChanged: (listener: () => void) => {
    mocks.subscribeAccount(listener);
    return () => undefined;
  },
}));

type AccountStateModule = typeof import('../mAccountState');
let store: AccountStateModule;

const flush = async (): Promise<void> => {
  await new Promise<void>(resolve => setTimeout(resolve, 0));
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => { resolve = next; });
  return { promise, resolve };
}

const PROFILE_A: CommunityAccountProfile = { nickname: '小七', avatar_url: null };
const PROFILE_B: CommunityAccountProfile = {
  nickname: '新乐友',
  avatar_url: 'https://example.com/avatar.png',
};

beforeEach(async () => {
  vi.resetModules();
  mocks.configured = true;
  mocks.getProfile.mockReset();
  mocks.getEmail.mockReset();
  mocks.subscribeAccount.mockReset();
  mocks.subscribeAccount.mockImplementation(() => () => undefined);
  store = await import('../mAccountState');
});

describe('M 站账号状态缓存', () => {
  it('首次进入只加载一次，再次进入直接复用 ready 缓存', async () => {
    mocks.getProfile.mockResolvedValue(PROFILE_A);
    mocks.getEmail.mockResolvedValue('player@example.com');

    store.ensureMCommunityAccountLoaded();
    await flush();
    expect(mocks.getProfile).toHaveBeenCalledTimes(1);
    expect(mocks.getEmail).toHaveBeenCalledTimes(1);
    expect(store.getMCommunityAccountState()).toEqual({
      status: 'ready',
      profile: PROFILE_A,
      loginEmail: 'player@example.com',
    });

    store.ensureMCommunityAccountLoaded();
    store.ensureMCommunityAccountLoaded();
    await flush();
    expect(mocks.getProfile).toHaveBeenCalledTimes(1);
    expect(mocks.getEmail).toHaveBeenCalledTimes(1);
    expect(store.getMCommunityAccountState().profile).toBe(PROFILE_A);
  });

  it('并发进入只发起一次账号请求', async () => {
    const profile = deferred<CommunityAccountProfile>();
    const email = deferred<string | null>();
    mocks.getProfile.mockReturnValue(profile.promise);
    mocks.getEmail.mockReturnValue(email.promise);

    store.ensureMCommunityAccountLoaded();
    store.ensureMCommunityAccountLoaded();
    expect(mocks.getProfile).toHaveBeenCalledTimes(1);
    expect(mocks.getEmail).toHaveBeenCalledTimes(1);

    profile.resolve(PROFILE_A);
    email.resolve('player@example.com');
    await flush();
    expect(store.getMCommunityAccountState().status).toBe('ready');
    expect(store.getMCommunityAccountState().profile).toBe(PROFILE_A);
  });

  it('请求途中强制刷新会补发一次并丢弃旧响应', async () => {
    const oldProfile = deferred<CommunityAccountProfile>();
    const oldEmail = deferred<string | null>();
    mocks.getProfile.mockReturnValueOnce(oldProfile.promise).mockResolvedValueOnce(PROFILE_B);
    mocks.getEmail.mockReturnValueOnce(oldEmail.promise).mockResolvedValueOnce('new@example.com');
    const snapshots: CommunityAccountProfile[] = [];
    const unsubscribe = store.subscribeMCommunityAccount(() => {
      const profile = store.getMCommunityAccountState().profile;
      if (profile) snapshots.push(profile);
    });

    store.ensureMCommunityAccountLoaded();
    const refresh = store.refreshMCommunityAccount({ silent: true });
    expect(mocks.getProfile).toHaveBeenCalledTimes(1);

    oldProfile.resolve(PROFILE_A);
    oldEmail.resolve('old@example.com');
    await refresh;
    expect(mocks.getProfile).toHaveBeenCalledTimes(2);
    expect(store.getMCommunityAccountState().profile).toBe(PROFILE_B);
    expect(store.getMCommunityAccountState().loginEmail).toBe('new@example.com');
    expect(snapshots).not.toContain(PROFILE_A);
    unsubscribe();
  });

  it('已有缓存时强制刷新保持 ready，不闪回 loading', async () => {
    mocks.getProfile.mockResolvedValueOnce(PROFILE_A);
    mocks.getEmail.mockResolvedValueOnce('old@example.com');
    store.ensureMCommunityAccountLoaded();
    await flush();

    const nextProfile = deferred<CommunityAccountProfile>();
    const nextEmail = deferred<string | null>();
    mocks.getProfile.mockReturnValueOnce(nextProfile.promise);
    mocks.getEmail.mockReturnValueOnce(nextEmail.promise);
    const refresh = store.refreshMCommunityAccount();
    expect(store.getMCommunityAccountState().status).toBe('ready');
    expect(store.getMCommunityAccountState().profile).toBe(PROFILE_A);

    nextProfile.resolve(PROFILE_B);
    nextEmail.resolve('new@example.com');
    await refresh;
    expect(store.getMCommunityAccountState()).toEqual({
      status: 'ready',
      profile: PROFILE_B,
      loginEmail: 'new@example.com',
    });
  });

  it('读取失败后再次进入会重试，并经历 loading 到 ready', async () => {
    mocks.getProfile.mockRejectedValueOnce(new Error('profile failed'));
    mocks.getEmail.mockResolvedValueOnce(null);
    store.ensureMCommunityAccountLoaded();
    await flush();
    expect(store.getMCommunityAccountState()).toEqual({
      status: 'error',
      profile: null,
      loginEmail: null,
    });

    mocks.getProfile.mockResolvedValueOnce(PROFILE_A);
    mocks.getEmail.mockResolvedValueOnce('player@example.com');
    store.ensureMCommunityAccountLoaded();
    expect(store.getMCommunityAccountState().status).toBe('loading');
    await flush();
    expect(mocks.getProfile).toHaveBeenCalledTimes(2);
    expect(store.getMCommunityAccountState()).toEqual({
      status: 'ready',
      profile: PROFILE_A,
      loginEmail: 'player@example.com',
    });
  });

  it('回到前台只有缓存过期才静默刷新，刷新期间保持 ready', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    mocks.getProfile.mockResolvedValueOnce(PROFILE_A);
    mocks.getEmail.mockResolvedValueOnce('old@example.com');
    store.ensureMCommunityAccountLoaded();
    await flush();

    now.mockReturnValue(1_000_000 + store.M_ACCOUNT_STALE_MS - 1);
    store.refreshMCommunityAccountIfStale();
    await flush();
    expect(mocks.getProfile).toHaveBeenCalledTimes(1);

    now.mockReturnValue(1_000_000 + store.M_ACCOUNT_STALE_MS);
    const nextProfile = deferred<CommunityAccountProfile>();
    const nextEmail = deferred<string | null>();
    mocks.getProfile.mockReturnValueOnce(nextProfile.promise);
    mocks.getEmail.mockReturnValueOnce(nextEmail.promise);
    store.refreshMCommunityAccountIfStale();
    expect(mocks.getProfile).toHaveBeenCalledTimes(2);
    expect(store.getMCommunityAccountState().status).toBe('ready');
    expect(store.getMCommunityAccountState().profile).toBe(PROFILE_A);

    nextProfile.resolve(PROFILE_B);
    nextEmail.resolve('new@example.com');
    await flush();
    expect(store.getMCommunityAccountState().profile).toBe(PROFILE_B);
    expect(store.getMCommunityAccountState().loginEmail).toBe('new@example.com');
    expect(now).toHaveBeenCalled();
  });

  it('账号变更事件触发静默刷新，期间保持 ready', async () => {
    mocks.getProfile.mockResolvedValueOnce(PROFILE_A);
    mocks.getEmail.mockResolvedValueOnce('old@example.com');
    store.ensureMCommunityAccountLoaded();
    await flush();
    expect(mocks.subscribeAccount).toHaveBeenCalledTimes(1);
    const listener = mocks.subscribeAccount.mock.calls[0]?.[0] as () => void;

    const nextProfile = deferred<CommunityAccountProfile>();
    const nextEmail = deferred<string | null>();
    mocks.getProfile.mockReturnValueOnce(nextProfile.promise);
    mocks.getEmail.mockReturnValueOnce(nextEmail.promise);
    listener();
    expect(mocks.getProfile).toHaveBeenCalledTimes(2);
    expect(store.getMCommunityAccountState().status).toBe('ready');

    nextProfile.resolve(PROFILE_B);
    nextEmail.resolve('new@example.com');
    await flush();
    expect(store.getMCommunityAccountState().profile).toBe(PROFILE_B);
  });

  it('社区服务未配置时保持 unavailable 且不发请求', async () => {
    vi.resetModules();
    mocks.configured = false;
    const unavailableStore = await import('../mAccountState');
    unavailableStore.ensureMCommunityAccountLoaded();
    await flush();
    expect(unavailableStore.getMCommunityAccountState()).toEqual({
      status: 'unavailable',
      profile: null,
      loginEmail: null,
    });
    expect(mocks.getProfile).not.toHaveBeenCalled();
    expect(mocks.getEmail).not.toHaveBeenCalled();
  });
});
