export const COMMUNITY_TAB_ID = 'community';
export const COMMUNITY_TITLE_LIMIT = 120;
export const COMMUNITY_SOURCE_LIMIT = 131072;
export const COMMUNITY_PAGE_SIZE = 24;
export const COMMUNITY_TAG_LIMIT = 5;
export const COMMUNITY_TAG_LENGTH_LIMIT = 20;
/** 分享弹窗中可一键添加的常见乐器／风格标签。 */
export const COMMUNITY_TAG_SUGGESTIONS = ['洞箫', '口琴', '钢琴', '古筝', '流行', '古风', '民谣', '古典'] as const;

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
  username: '用户名',
  usernameHint: '3 至 24 位英文字母、数字或下划线',
  password: '密码',
  passwordHint: '至少 10 个字符',
  invite: '邀请码',
  inviteHint: '6 位字母或数字，不区分大小写',
  login: '登录',
  register: '使用邀请码注册',
  createAccount: '注册并登录',
  communityAccount: '社区账号',
  loadingAccount: '加载中',
  editNickname: '修改昵称',
  saveNickname: '保存昵称',
  nicknameSaved: '昵称已更新。',
  authError: '登录失败，请检查用户名和密码后重试。',
  profileError: '暂时无法读取社区账号，请重试。',
  nicknameError: '昵称需为 1 至 32 个字符的单行文本，且不能包含控制字符。',
  nicknameEmpty: '昵称不能为空。',
  nicknameTooLong: '昵称最多 32 个字符。',
  nicknameInvalidChars: '昵称不能包含换行或控制字符。',
  nicknameTaken: '该昵称已被使用，请换一个。',
  nicknameSaveError: '昵称保存失败，请重试。',
  nicknameRule: '1 至 32 个字符，单行，且不能与其他社区账号重复。',
  registerError: '暂时无法完成注册。如曾提交成功，可直接尝试登录。',
  invalidFields: '请检查用户名、密码和邀请码格式。',
  inviteUnavailable: '邀请码无效、已使用或已撤销。',
  usernameTaken: '用户名已被使用，请换一个。',
  signIn: '登录后即可发布曲谱。',
  sharedBy: '分享者',
  switchAccount: '退出社区账号',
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
  myScoresTitle: '我分享的曲谱',
  myScoresLoading: '加载中',
  myScoresEmpty: '还没有分享过社区曲谱。',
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
  personalPracticeScopeNotice: '登录后自动同步个人练习日历与时长。首次同步会先确认本机尚未归属的历史；单曲累计遍数、趋势、评分、录音、曲谱和本地目录仍按本机管理，同一浏览器中的本地曲库继续共用。',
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
  localSharePreviewTitle: '本机练习记录',
  accountSharePreviewTitle: '账号汇总',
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

/** 社区账号入口与悬浮提示共用的标签：已登录显示「社区账号 · 昵称」。 */
export function formatCommunityAccountLabel(nickname?: string | null): string {
  const trimmed = typeof nickname === 'string' ? nickname.trim() : '';
  return trimmed ? `${communityText.communityAccount} · ${trimmed}` : communityText.communityAccount;
}

export function formatPracticeDuration(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const remainingSeconds = safe % 60;
  if (hours > 0) return `${hours} 小时 ${minutes} 分钟`;
  if (minutes > 0) return `${minutes} 分钟${remainingSeconds > 0 ? ` ${remainingSeconds} 秒` : ''}`;
  return `${remainingSeconds} 秒`;
}

export function formatPracticeSharingStats(stats: {
  readonly practice_count: number;
  readonly practice_duration_seconds: number;
  readonly active_days: number;
}): string {
  const count = Number.isFinite(stats.practice_count) && stats.practice_count > 0
    ? Math.floor(stats.practice_count) : 0;
  const activeDays = Number.isFinite(stats.active_days) && stats.active_days > 0
    ? Math.floor(stats.active_days) : 0;
  return `练习 ${count} 遍 · 时长 ${formatPracticeDuration(stats.practice_duration_seconds)} · 活跃 ${activeDays} 天`;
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
