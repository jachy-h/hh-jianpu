// ============================================================
// accountConfig.ts — M 站「我的」社区账号固定文案
// ============================================================

export const M_ACCOUNT_COPY = {
  loading: '正在读取账号状态…',
  loadError: '暂时无法读取社区账号，请重试',
  retry: '重试',
  loggedInBadge: '已登录',
  localBadge: '本地存储',
  logout: '退出登录',
  logoutHint: '退出后保留本机曲谱与未同步的练习记录',
  authRegisterModeLabel: '注册',
  authBusyLogin: '正在登录…',
  authBusyRegister: '正在注册…',
  authOffline: '当前离线，连接网络后再登录',
  loginSuccess: (nickname: string) => `已登录：${nickname}`,
  registerSuccess: (nickname: string) => `注册成功，已登录：${nickname}`,
  logoutSuccess: '已退出登录',
  logoutError: '退出登录失败，请重试',
} as const;
