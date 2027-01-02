export const COMMUNITY_TAB_ID = 'community';
export const COMMUNITY_TITLE_LIMIT = 120;
export const COMMUNITY_SOURCE_LIMIT = 131072;
export const COMMUNITY_PAGE_SIZE = 24;
export const COMMUNITY_TAG_LIMIT = 5;
export const COMMUNITY_TAG_LENGTH_LIMIT = 20;
/** 分享弹窗中可一键添加的常见乐器／风格标签。 */
export const COMMUNITY_TAG_SUGGESTIONS = ['洞箫', '口琴', '钢琴', '古筝', '流行', '古风', '民谣', '古典'] as const;

/** 社区账号凭据输入规则，主站与 M 站表单共用。 */
export const COMMUNITY_PASSWORD_MIN_LENGTH = 10;
export const COMMUNITY_EMAIL_MAX_LENGTH = 254;
export const COMMUNITY_SYNTHETIC_EMAIL_DOMAIN = 'community.hh-jianpu.invalid';

const COMMUNITY_EMAIL_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const COMMUNITY_EMAIL_CONTROL_PATTERN = /[\p{Cc}\u2028\u2029]/u;

export function normalizeCommunityEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** 社区账号邮箱校验：真实邮箱格式，拒绝内部合成邮箱域名。 */
export function isValidCommunityEmail(value: string): boolean {
  const email = normalizeCommunityEmail(value);
  if (!email || email.length > COMMUNITY_EMAIL_MAX_LENGTH || COMMUNITY_EMAIL_CONTROL_PATTERN.test(email)) {
    return false;
  }
  if (email.endsWith(`@${COMMUNITY_SYNTHETIC_EMAIL_DOMAIN}`)) return false;
  const at = email.indexOf('@');
  if (at < 1 || at > 64) return false;
  return COMMUNITY_EMAIL_PATTERN.test(email);
}

/** 登录账号标识映射为 Supabase Auth 邮箱：含 `@` 按真实邮箱，否则按旧用户名合成邮箱。 */
export function communityLoginEmail(identifier: string): string {
  const value = identifier.trim();
  if (value.includes('@')) return normalizeCommunityEmail(value);
  return `${value.toLowerCase()}@${COMMUNITY_SYNTHETIC_EMAIL_DOMAIN}`;
}

/** 旧账号未绑定真实邮箱时，Supabase Auth 中保存的是内部合成邮箱。 */
export function isCommunitySyntheticEmail(email: string | null | undefined): boolean {
  return !email || email.toLowerCase().endsWith(`@${COMMUNITY_SYNTHETIC_EMAIL_DOMAIN}`);
}

/** 只有社区分类选中且未搜索时，底部才切换为社区练习记录。 */
export function shouldShowCommunityPracticeCalendar(libraryTab: string, isSearching: boolean): boolean {
  return libraryTab === COMMUNITY_TAB_ID && !isSearching;
}

export const communityText = {
  tab: '社区分享',
  share: '分享曲谱',
  shareTip: '分享或打印',
  shareToCommunity: '分享到社区',
  practiceCard: '分享/打印-练习卡',
  shareToCommunityHint: '发布到社区分享，登录社区账号后可管理。',
  shareStepCommunity: '分享到社区',
  shareStepAuth: '登录社区账号',
  shareStepConfirm: '确认分享信息',
  shareStepDuplicate: '重复曲谱',
  shareStepConflict: '社区已有新版本',
  shareStepDone: '分享完成',
  immutableNotice: '在本地修改后，可把新版本更新到已分享的曲谱；也可以重新分享为一首新的社区曲谱。',
  editConfirmTitle: '修改这份社区曲谱？',
  editConfirmBody: '修改后会保存为你自己的版本，社区原曲谱以后有更新时不会覆盖你的修改。原曲谱的来源信息会保留，方便之后查看或重新分享。',
  editConfirmContinue: '继续修改',
  editConfirmCancel: '取消',
  communityUpdatedStatus: (shortId: string | null | undefined, version: number) => `来自社区${shortId ? ` @${shortId}` : ''} · 第 ${version} 版 · 社区更新后会自动同步`,
  communityOwnerStatus: (version: number, dirty: boolean) => dirty ? `已发布第 ${version} 版 · 本地有修改，可更新到社区` : `已发布到社区 · 第 ${version} 版`,
  communityForkStatus: (shortId: string | null | undefined, version: number) => `我的修改版 · 不会自动同步社区更新${shortId ? ` · 来自 @${shortId} 第 ${version} 版` : ''}`,
  communityLineageLabel: (title: string | null | undefined, shortId: string | null | undefined, version: number | null | undefined) => {
    const source = title ? `《${title}》` : '';
    const suffix = [shortId ? `@${shortId}` : '', version ? `第 ${version} 版` : ''].filter(Boolean).join(' ');
    return `来自${source}${source && suffix ? ' ' : ''}${suffix}`.trim();
  },
  communityRemovedDetach: '转为本地曲谱',
  communityRemovedNotice: '原社区曲谱已撤下，本地副本仍可继续使用。',
  communitySyncError: '已保留本地内容，稍后会自动重试同步。',
  shareActionUpdate: '更新社区',
  shareUpdateStep: '更新社区曲谱',
  shareUpdateTitle: '更新社区版本',
  shareUpdateNotice: (version: number) => `本次会把本地修改更新到原社区曲谱（第 ${version} 版 → 第 ${version + 1} 版），曲谱链接和练习记录保持不变。`,
  shareUpdateDone: '已更新到社区。',
  shareUpdateConflict: '社区曲谱已在其他地方更新，本次没有覆盖。',
  shareUpdateConflictNotice: (version: number) => `社区当前是第 ${version} 版。你可以先查看最新版本，或确认以本地内容更新到最新版本。`,
  shareUpdateOverwrite: '以本地内容更新',
  sharePublishDerivedNotice: (title: string | null | undefined, shortId: string | null | undefined, version: number) => `将发布为一首新的社区曲谱，并注明${title ? `来自《${title}》` : '来源'}${shortId ? ` @${shortId}` : ''} 第 ${version} 版；原曲谱不会被修改。`,
  shareAlreadyPublished: (version: number) => `已发布到社区第 ${version} 版，本地内容与社区一致。`,
  shareAdoptOwned: '关联到我的社区曲谱',
  shareAdoptOwnedNotice: '社区已有你发布的相同曲谱，可以先关联，之后在本地修改后再更新社区版本。',
  shareBindError: '曲谱已发布，但本地关联保存失败，请稍后重新打开分享窗口重试。',
  updateScore: '确认更新',
  sharePullRemote: '使用社区最新版',
  sharePulledRemote: (version: number) => `已更新为社区第 ${version} 版。`,
  sharePullError: '暂时无法读取社区最新版，请稍后重试。',
  tagLabel: '标签（Tag）',
  tagHint: `最多 ${COMMUNITY_TAG_LIMIT} 个，每个不超过 ${COMMUNITY_TAG_LENGTH_LIMIT} 字，回车、空格或逗号添加`,
  tagPlaceholder: '如：流行',
  tagInlinePlaceholder: '请输入标签',
  tagInlineCreate: (tag: string) => `新增标签「${tag}」`,
  tagInlineEmpty: '暂无已有标签，输入即可新增',
  tagInlineLoading: '正在搜索标签…',
  tagInlineInvalid: `标签最多 ${COMMUNITY_TAG_LIMIT} 个，每个 ${COMMUNITY_TAG_LENGTH_LIMIT} 个字符以内，不能包含控制字符。`,
  tagInlineOptionsLabel: '已有标签',
  tagSuggestionsLabel: '推荐：',
  tagMatchesLabel: '已有标签：',
  tagSearching: '正在搜索…',
  tagNoMatches: '没有匹配的已有标签',
  addTagLabel: '添加标签',
  invalidTags: `标签最多 ${COMMUNITY_TAG_LIMIT} 个，每个 ${COMMUNITY_TAG_LENGTH_LIMIT} 个字符以内，回车、空格或逗号添加。`,
  removeTagLabel: '移除标签',
  editScoreTags: '编辑标签',
  addScoreTags: '添加标签',
  saveScoreTags: '保存标签',
  savingScoreTags: '正在保存…',
  scoreTagsSaved: '标签已更新。',
  scoreTagsUpdateError: '暂时无法更新标签，请重试。',
  existingTags: '社区已有标签',
  tagsAriaLabel: '标签',
  tagFilterLabel: '按标签筛选',
  tagFilterAll: '全部',
  tagFilterEmpty: '该标签下还没有曲谱。',
  tagFilterLimit: 20,
  invalidScore: '这首曲谱未通过解析，请修正后再分享。',
  invalidTitle: '请输入 1 至 120 个字符的曲名，曲名须为单行。',
  sourceTooLarge: '曲谱源码超过 128 KB，无法发布。',
  unavailable: '社区分享暂不可用。',
  loading: '加载中',
  opening: '加载中',
  empty: '社区还没有曲谱。',
  loadError: '无法加载社区曲谱，请重试。',
  loadMore: '加载更多',
  retry: '重试',
  loginIdentifier: '邮箱或用户名',
  loginIdentifierHint: '已绑定邮箱或新注册账号请填邮箱；未绑定邮箱的老账号可填用户名',
  email: '邮箱',
  emailHint: '用于登录社区账号，例如 name@example.com',
  password: '密码',
  passwordHint: '至少 10 个字符',
  login: '登录',
  loginTip: '登录社区账号',
  register: '使用邮箱注册',
  createAccount: '注册并登录',
  communityAccount: '社区账号',
  accountAuthTitle: '登录社区账号',
  accountAuthDescription: '发布曲谱，并在不同设备间同步练习记录。',
  accountPageTitle: '个人中心',
  accountHeaderSubtitle: '管理社区分享与练习记录',
  accountTabsLabel: '社区账号内容',
  accountTabScores: '我的谱子',
  accountTabPractice: '练习统计',
  accountAuthModeLabel: '登录或注册',
  loadingAccount: '加载中',
  editNickname: '修改昵称',
  saveNickname: '保存昵称',
  nicknameSaved: '昵称已更新。',
  authError: '登录失败，请检查邮箱/用户名和密码后重试。',
  loginEmailSection: '登录邮箱',
  loginEmailUnbound: '未绑定邮箱',
  loginEmailUnboundHint: '绑定后可使用邮箱登录社区账号，账号资料与曲谱保持不变。',
  loginEmailBoundHint: '用于登录社区账号，修改后需使用新邮箱登录。',
  bindEmail: '绑定邮箱',
  changeEmail: '修改邮箱',
  newEmail: '新邮箱',
  currentPassword: '当前密码',
  currentPasswordHint: '请输入当前登录密码以确认身份',
  emailChangeNoticeUnbound: '绑定后请使用新邮箱登录，原用户名将不能登录。',
  emailChangeNoticeBound: '修改后请使用新邮箱登录，原邮箱将不能登录。',
  saveEmail: '保存邮箱',
  savingEmail: '正在保存…',
  emailUpdateSuccess: '登录邮箱已更新，请使用新邮箱登录。',
  emailUpdateError: '暂时无法更新登录邮箱，请重试。',
  emailSame: '新邮箱不能与当前邮箱相同。',
  invalidEmail: '请输入有效的邮箱地址。',
  currentPasswordRequired: '请输入当前密码。',
  invalidPassword: '当前密码不正确。',
  invalidCredentials: '登录状态已失效，请重新登录。',
  profileError: '暂时无法读取社区账号，请重试。',
  nicknameError: '昵称需为 1 至 32 个字符的单行文本，且不能包含控制字符。',
  nicknameEmpty: '昵称不能为空。',
  nicknameTooLong: '昵称最多 32 个字符。',
  nicknameInvalidChars: '昵称不能包含换行或控制字符。',
  nicknameTaken: '该昵称已被使用，请换一个。',
  nicknameSaveError: '昵称保存失败，请重试。',
  nicknameRule: '1 至 32 个字符，单行，且不能与其他社区账号重复。',
  registerError: '暂时无法完成注册。如曾提交成功，可直接尝试登录。',
  invalidFields: '请检查邮箱和密码格式。',
  emailTaken: '该邮箱已被注册，请直接登录。',
  rateLimited: '操作过于频繁，请稍后再试。',
  signIn: '登录后即可发布曲谱。',
  sharedBy: '分享者',
  switchAccount: '登出',
  accountSignOutConfirmTitle: '确认登出？',
  accountSignOutConfirmNotice: '登出后，本机「我的谱子」与未同步的练习记录仍会保留。',
  accountSignOutSectionTitle: '登录状态',
  accountSignOutSectionNotice: '当前已登录社区账号，可随时切换或登出。',
  accountSignOutConfirm: '确认登出',
  accountSigningOut: '正在登出…',
  publish: '确认发布',
  publishing: '正在处理…',
  published: '已分享到社区。',
  duplicate: '社区已有相同曲谱。',
  duplicateNotice: '完整源码与社区现有曲谱完全相同，未重复发布。',
  missing: '社区曲谱已不存在，请重新发布。',
  publishError: '未能确认发布结果。请用当前操作重试。',
  viewExisting: '查看已有曲谱',
  viewCommunity: '查看社区分享',
  cancel: '取消',
  close: '关闭',
  myScoresTitle: '我的谱子',
  myScoresManageHint: '汇总本机曲谱、社区分享与云同步状态。',
  myScoresBetaLabel: 'BETA',
  myScoresStatLocal: '本机谱子',
  myScoresStatShared: '已分享',
  myScoresStatCloudSynced: '已云同步',
  myScoresStatPractice: '累计练习',
  myScoresUnitScore: '首',
  myScoresUnitTimes: '遍',
  myScoresShareStatusActive: (count: number) => `已分享 ${count} 首社区曲谱`,
  myScoresShareStatusEmpty: '暂未分享社区曲谱',
  myScoresShareStatusHint: '已分享到社区的曲谱会公开显示在社区分享中。',
  myScoresSyncStatusActive: (count: number) => `已云同步 ${count} 首曲谱`,
  myScoresSyncStatusEmpty: '暂无云同步曲谱',
  myScoresSyncStatusError: '社区分享状态读取失败',
  myScoresSyncStatusHint: '来自社区并自动跟随云端更新的本地副本计为已云同步。',
  myScoresLoading: '加载中',
  myScoresCommunityLoading: '正在更新社区分享状态…',
  myScoresEmpty: '还没有曲谱。',
  myScoresEmptyHint: '在首页新建或导入曲谱后，会显示在这里。',
  scoreMarkShared: '已分享',
  scoreMarkCloudSynced: '已云同步',
  myScoresError: '暂时无法读取我分享的曲谱，请重试。',
  deleteScore: '删除',
  confirmDeleteScore: '确认删除',
  deletingScore: '正在删除…',
  deleteScoreNotice: '只删除社区分享，本机「我的谱子」和练习记录不受影响；其他人已保存的本地副本也不会被删除。',
  scoreDeleted: '已从社区删除。',
  scoreMissing: '这首社区曲谱已不存在，已刷新列表。',
  deleteScoreError: '删除失败，请重试。',
  newestTitle: '最新曲谱',
  shareAnonymous: '匿名分享',
  sharePracticeTitle: '参与社区统计',
  sharePracticeToggle: '参与社区统计',
  sharePracticeNotice: '参与统计后，本机历史中尚未归属的练习需确认后才会并入当前账号，已归属的练习随原账号保留。所有曲谱的练习按日公开汇总人数、遍数和时长，匹配到社区曲谱的练习还会公开练习者头像、昵称和最近一次练习时间。社区练习记录最多显示 5 个头像和昵称，曲谱卡片最多显示 3 个。当天至少有 1 个账号练习就展示汇总。上传内容不含曲谱源码、歌词或录音。同一条会话跨设备只计一次。关闭后会删除已公开的统计，重新参与会同步该账号的本机练习历史。',
  practiceMergeOnLogin: '参与社区统计时，本机尚未归属的练习需确认后才会并入当前账号。',
  personalPracticeTitle: '个人练习记录',
  personalPracticeSynced: '已同步',
  syncStatusTitle: '同步状态',
  syncStatusSyncing: '同步中…',
  syncStatusError: '同步失败',
  syncStatusIdle: '未同步',
  practiceScopeSummary: '同步范围说明',
  personalPracticeScopeNotice: '登录后自动同步个人练习日历与时长。录音不会同步。',
  personalPracticeLoading: '加载中',
  personalPracticeSyncing: '正在同步个人练习记录…',
  personalPracticeSyncError: '个人练习记录同步失败，请检查网络后重试。',
  personalPracticeMergeError: '合并本机练习历史失败，请重试。',
  personalPracticeRetry: '重试同步',
  personalPracticeMergeEntry: '合并本机历史',
  personalPracticePendingLabel: '待上传',
  personalPracticeLastSyncedLabel: '最近同步',
  personalPracticeOfflineHint: '当前离线或同步未完成，下载内容可能未包含云端全部记录。',
  personalPracticeEmptyHint: '还没有可恢复的个人练习记录',
  personalPracticeDisabledHint: '当前未连接社区服务，练习记录仅保存在本机。',
  mergeDialogTitle: '合并本机练习历史',
  mergeDialogScopeNotice: '仅合并个人练习日历与时长。单曲累计遍数、评分、录音、曲谱和本地目录仍按本机逻辑管理；同一浏览器中的本地曲库继续共用。',
  mergeDialogLegacyNotice: '旧版每日练习没有唯一 ID，两台设备各自的旧记录若落在同一天，合并后可能少算。',
  mergeDialogSharingEnabled: '当前已参与社区统计。合并后，这批练习也会按现有规则计入公开的社区每日汇总；如不希望公开，可以先关闭社区统计。',
  mergeDialogSharingDisabled: '当前未参与社区统计。合并后只保存为个人练习记录，不会公开到社区。',
  mergeDialogSharingUnknown: '合并会先保存为个人练习记录；社区统计开关可稍后在社区账号中调整。',
  mergeDialogDisableSharing: '先关闭社区统计',
  mergeDialogDisablingSharing: '正在关闭…',
  mergeDialogSharingDisabledDone: '已关闭社区统计，合并只会保存为个人记录。',
  mergeDialogDisableSharingError: '暂时无法关闭社区统计，请重试。',
  mergeDialogConfirm: '合并到我的账号',
  mergeDialogConfirming: '正在合并…',
  mergeDialogSkip: '暂不合并',
  mergeDialogOpen: '合并本机练习历史',
  personalPracticeConflictNotice: '有部分记录已归属其他社区账号，已跳过且不会覆盖原归属。',
  loadingPracticeSharing: '加载中',
  savingPracticeSharing: '正在更新社区统计设置…',
  sharingLoadError: '暂时无法读取社区统计设置，请重试。',
  sharingError: '暂时无法更新社区统计设置，请重试。',
  sharingEnabledMessage: '已参与社区统计。',
  sharingDisabledMessage: '已退出社区统计，并删除已统计的数据。',
  accountPracticeStatsTitle: '练习统计',
  practiceSummaryAriaLabel: '练习统计摘要',
  practiceTrendTitle: '近14天',
  practiceTrendMetricLabel: '统计指标',
  practiceTrendCount: '次数',
  practiceTrendDuration: '时长',
  practiceTrendToday: '今天',
  practiceTrendTotalLabel: '合计',
  practiceTrendEmpty: '近 14 天还没有练习记录',
  practiceTrendAria: (metricLabel: string, total: string) => `近 14 天练习${metricLabel}合计：${total}`,
  practiceCompareTitle: '本机与账号汇总对比',
  localSharePreviewTitle: '本机练习记录',
  accountSharePreviewTitle: '账号汇总',
  accountShareDisabledNote: '当前未参与社区统计。',
  practiceCountLabel: '练习次数',
  practiceDurationLabel: '练习时长',
  activeDaysLabel: '活跃天数',
  lastPracticedLabel: '最近练习',
  noneValue: '—',
} as const;

const COMMUNITY_NICKNAME_ERROR_MESSAGES: readonly string[] = [
  communityText.nicknameEmpty,
  communityText.nicknameTooLong,
  communityText.nicknameInvalidChars,
  communityText.nicknameTaken,
  communityText.nicknameSaveError,
  communityText.nicknameError,
];

/** 判断提示文案是否属于昵称保存校验错误，避免账号弹窗统一回退成读取错误。 */
export function isCommunityNicknameErrorMessage(message: string): boolean {
  return COMMUNITY_NICKNAME_ERROR_MESSAGES.includes(message);
}

export function formatDeleteScorePrompt(title: string): string {
  return `确认从社区删除《${title}》？`;
}

export function formatRemoveTagLabel(tag: string): string {
  return `${communityText.removeTagLabel} ${tag}`;
}

export function formatAddTagLabel(tag: string): string {
  return `${communityText.addTagLabel} ${tag}`;
}

export function formatScoreTagsActionLabel(title: string, hasTags: boolean): string {
  return `${hasTags ? communityText.editScoreTags : communityText.addScoreTags}：${title}`;
}

/** 账号入口的无障碍标签：已登录显示「社区账号 · 昵称」，未登录显示「登录」。 */
export function formatCommunityAccountLabel(nickname?: string | null): string {
  const trimmed = typeof nickname === 'string' ? nickname.trim() : '';
  return trimmed ? `${communityText.communityAccount} · ${trimmed}` : communityText.login;
}

export function formatPracticeDuration(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const remainingSeconds = safe % 60;
  if (hours > 0) return `${hours} 小时${minutes > 0 ? ` ${minutes} 分钟` : ''}`;
  if (minutes > 0) return `${minutes} 分钟${remainingSeconds > 0 ? ` ${remainingSeconds} 秒` : ''}`;
  return `${remainingSeconds} 秒`;
}

export function formatPracticeCount(count: number): string {
  const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  return `${safe} 遍`;
}

export function formatPracticeActiveDays(days: number): string {
  const safe = Number.isFinite(days) && days > 0 ? Math.floor(days) : 0;
  return `${safe} 天`;
}

export function formatPracticeSharingStats(stats: {
  readonly practice_count: number;
  readonly practice_duration_seconds: number;
  readonly active_days: number;
}): string {
  return `练习 ${formatPracticeCount(stats.practice_count)} · 时长 ${formatPracticeDuration(stats.practice_duration_seconds)} · 活跃 ${formatPracticeActiveDays(stats.active_days)}`;
}

/** 社区分享曲谱计数。 */
export function formatCommunityScoreCount(count: number): string {
  const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  return `${safe} 首`;
}

export function formatLastPracticed(value: string | null | undefined): string {
  if (!value) return communityText.noneValue;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? new Date(time).toLocaleString() : communityText.noneValue;
}

export function formatPersonalPracticeLastSynced(timestamp: number | null | undefined): string {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp) || timestamp <= 0) return communityText.noneValue;
  return new Date(timestamp).toLocaleString();
}

export function formatPersonalPracticePending(count: number): string {
  const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  return `${safe} 条`;
}

export function formatPersonalPracticeConflictNotice(count: number): string {
  const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  return safe > 0
    ? `有 ${safe} 条记录已归属其他社区账号，已跳过且不会覆盖原归属。`
    : communityText.personalPracticeConflictNotice;
}

export function formatPersonalPracticeMergeSummary(
  startDate: string,
  endDate: string,
  activeDays: number,
  totalCount: number,
): string {
  const range = startDate === endDate ? startDate : `${startDate} 至 ${endDate}`;
  return `${range}，共 ${Math.max(0, Math.floor(activeDays))} 天 ${Math.max(0, Math.floor(totalCount))} 遍`;
}

export function formatPersonalPracticeMergeTarget(nickname: string): string {
  const name = nickname.trim() || communityText.communityAccount;
  return `将把本机尚未归属的练习合并到「${name}」。`;
}

/** 社区曲谱分享人展示名；旧数据或昵称缺失时回退「匿名分享」。 */
export function formatCommunitySharerName(nickname: string | null | undefined): string {
  const trimmed = typeof nickname === 'string' ? nickname.trim() : '';
  return trimmed || communityText.shareAnonymous;
}

export function formatCommunityDay(value: string | null | undefined): string {
  if (!value) return '';
  const raw = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = new Date(raw);
  if (!Number.isFinite(parsed.getTime())) return raw;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(parsed);
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}
