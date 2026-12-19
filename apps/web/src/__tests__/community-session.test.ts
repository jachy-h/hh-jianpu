import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCommunityClient: vi.fn(),
  clearPracticeSharingCache: vi.fn(),
}));

vi.mock('../services/communityScores', () => ({
  getCommunityClient: mocks.getCommunityClient,
}));
vi.mock('../services/practiceSharing', () => ({
  clearPracticeSharingCache: mocks.clearPracticeSharingCache,
}));

describe('退出社区账号会话', () => {
  beforeEach(() => {
    mocks.getCommunityClient.mockReset();
    mocks.clearPracticeSharingCache.mockReset();
  });

  it('只退出本机会话并在成功后清除练习统计缓存', async () => {
    const signOut = vi.fn(async () => ({ error: null }));
    mocks.getCommunityClient.mockResolvedValue({ auth: { signOut } });
    const { signOutCommunityAccount } = await import('../services/communitySession');
    await signOutCommunityAccount();
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mocks.clearPracticeSharingCache).toHaveBeenCalledTimes(1);
  });

  it('退出失败时抛出错误且不清除缓存', async () => {
    const signOut = vi.fn(async () => ({ error: new Error('signout failed') }));
    mocks.getCommunityClient.mockResolvedValue({ auth: { signOut } });
    const { signOutCommunityAccount } = await import('../services/communitySession');
    await expect(signOutCommunityAccount()).rejects.toThrow('signout failed');
    expect(mocks.clearPracticeSharingCache).not.toHaveBeenCalled();
  });
});
