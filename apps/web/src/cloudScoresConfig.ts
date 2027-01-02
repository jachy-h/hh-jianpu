/** 「我的谱子」云同步：客户端限制、状态文案与提示。 */

export const CLOUD_SCORE_DEFAULT_LIMIT = 50;
export const CLOUD_SCORE_LIMIT_MAX = 1000;
export const CLOUD_SCORE_TITLE_LIMIT = 300;
export const CLOUD_SCORE_SOURCE_LIMIT = 131072;
export const CLOUD_SCORE_COMMUNITY_LIMIT = 4096;
export const CLOUD_SCORE_TOMBSTONE_DAYS = 90;
export const CLOUD_SCORE_PUSH_BATCH_SIZE = 100;

export type CloudScoreItemStatus = 'synced' | 'pending' | 'local_only' | 'quota' | 'invalid';

export const cloudScoresText = {
  sectionTitle: '云同步',
  sectionAriaLabel: '我的谱子云同步',
  loginHint: '登录社区账号后可开启云同步，自动同步「我的谱子」。',
  loginAction: '登录',
  disabledHint: '开启后会自动把「我的谱子」同步到社区账号云端，换设备登录并开启后可恢复。',
  enableAction: '开启云同步',
  syncNow: '立即同步',
  syncingNow: '同步中…',
  manage: '管理云同步',
  disableAction: '关闭云同步',
  close: '关闭',
  cancel: '取消',
  loading: '正在读取云端状态…',
  syncing: '同步中…',
  firstSyncing: '正在完成首次同步…',
  syncedNever: '已开启，等待同步',
  syncedAt: (time: string) => `已同步 · ${time}`,
  pendingCount: (count: number) => `待同步 ${count} 项`,
  errorFallback: '云同步失败，稍后会自动重试。',
  retry: '重试',
  loadingPreviewError: '暂时无法读取云端状态，请重试。',
  quota: (used: number, limit: number) => `已同步 ${used} / ${limit} 首`,
  quotaAriaLabel: '云同步额度使用情况',
  overLimitBanner: (used: number, limit: number, extra: number) =>
    `云端已有 ${used} 首，超出当前上限 ${limit} 首（多出 ${extra} 首）。已有云端曲谱不会自动删除，但无法继续上传新谱，请移出部分云端曲谱或联系管理员调整上限。`,
  overLimitManageAction: '管理云端曲谱',
  quotaFullHint: '云端已达上限，先移出其他云端曲谱后再同步这首。',
  entryLabelSyncing: '同步中…',
  entryLabelPending: (count: number) => `待同步 ${count} 项`,
  entryLabelSynced: '云同步 · 已同步',
  entryAriaSyncing: '云同步：正在同步，点击管理',
  entryAriaPending: (count: number) => `云同步：待同步 ${count} 项，点击管理`,
  entryAriaSynced: '云同步：已同步，点击管理',
  enableCompleted: '云同步已完成',
  enableStarted: '已开启云同步',
  enableSyncFailed: '已开启云同步，但首次同步失败，稍后会自动重试。',
  itemStatus: {
    synced: '已同步',
    pending: '待同步',
    local_only: '仅本机',
    quota: '超出上限',
    invalid: '无法同步',
  } satisfies Record<CloudScoreItemStatus, string>,
  itemStatusShort: {
    synced: '已同步',
    pending: '待同步',
    local_only: '仅本机',
    quota: '超出上限',
    invalid: '无法同步',
  } satisfies Record<CloudScoreItemStatus, string>,
  itemTooltip: {
    synced: '已同步到云端',
    pending: '本机改动会在稍后自动同步到云端',
    local_only: '已设为仅保留在本机，不会同步或删除云端副本',
    quota: '云端已达到同步上限，这首暂时只保留在本机',
    invalid: '曲谱字段超出云端限制，无法同步',
  } satisfies Record<CloudScoreItemStatus, string>,
  invalidReason: {
    id: '曲谱 ID 格式不符合云端要求',
    title: `曲名需为 1–${CLOUD_SCORE_TITLE_LIMIT} 个字符的单行文本`,
    source: `谱文长度需在 1–128 KB 之间`,
    sourceEmpty: '谱文不能为空',
    timestamp: '曲谱时间戳超出允许范围',
    community: '社区关联信息过大，无法同步',
  },
  confirmTitle: '开启云同步',
  confirmDescription: '开启后将把本机与云端的「我的谱子」合并，并在之后自动同步。',
  confirmSummary: (upload: number, download: number, update: number, conflict: number, cloudDelete: number) =>
    [
      `上传 ${upload} 首`,
      `下载 ${download} 首`,
      `更新 ${update} 首`,
      conflict > 0 ? `冲突 ${conflict} 首` : null,
      cloudDelete > 0 ? `同步删除云端 ${cloudDelete} 首` : null,
    ].filter(Boolean).join('，'),
  confirmCounts: (local: number, cloud: number, limit: number) =>
    `本机 ${local} 首，云端 ${cloud} 首，当前上限 ${limit} 首`,
  confirmCandidatesTitle: (count: number, slots: number) =>
    count > slots
      ? `本机有 ${count} 首待上传，仅剩 ${slots} 个同步名额。请选择要同步的曲谱：`
      : `本机有 ${count} 首可上传，请选择要同步的曲谱（取消勾选仅保留在本机）：`,
  confirmCandidatesEmpty: '本机没有需要上传的曲谱。',
  confirmSelectedCount: (selected: number, total: number) => `已选择 ${selected} / ${total} 首`,
  confirmRemainingLocal: (count: number) => `其余 ${count} 首保留在本机`,
  confirmCandidateLocalOnly: '仅保留在本机',
  confirmConflictHint: (count: number) =>
    `有 ${count} 首曲谱本机与云端都有改动：较新的版本保留原曲谱，另一版本会另存为「（冲突副本）」。`,
  confirmCloudDeleteHint: (count: number) =>
    `同步后会从云端删除或移出 ${count} 首，本机现有曲谱不会丢失。`,
  confirmNoSlots: '云端名额已满，仍可开启同步以下载云端曲谱；之后可在管理弹窗中移出云端曲谱腾出名额。',
  confirmInvalidHint: (count: number) => `有 ${count} 首曲谱超出云端字段限制，将保留在本机且不会上传。`,
  confirmEnable: '开启并同步',
  confirmEnabling: '正在开启并同步…',
  confirmOverLimit: (used: number, limit: number) =>
    `云端当前已保存 ${used} 首，超过上限 ${limit} 首；开启后需先移出部分云端曲谱，才能继续上传新谱。`,
  manageTitle: '管理云同步',
  manageDescription: '云同步只同步曲谱标题、谱文与社区关联，不同步录音和练习记录。移出云端不会删除本机曲谱。',
  manageQuota: (used: number, limit: number) => `云端已保存 ${used} 首，上限 ${limit} 首`,
  manageFullQuota: (limit: number) =>
    `云端已达上限 ${limit} 首，新曲谱仅保留在本机；移出云端曲谱后可继续同步。`,
  manageEmpty: '本机还没有可管理的曲谱。',
  manageFilterAria: '按同步状态筛选',
  manageFilterEmpty: '当前筛选下没有曲谱。',
  manageFilterClear: '清除筛选',
  manageFilter: {
    all: '全部',
    synced: '已同步',
    pending: '待同步',
    local_only: '仅本机',
    attention: '需处理',
  } as const,
  manageActionSync: '同步到云端',
  manageActionRelease: '移出云端',
  manageReleaseBusy: '正在移出…',
  manageSyncBusy: '正在同步…',
  manageUploadDone: '已同步到云端',
  manageLocalOnlyHint: '仅保留在本机，不会自动上传',
  manageQuotaHint: '云端已达上限，移出其他曲谱或请管理员调整上限后可同步',
  manageInvalidHint: (reason: string) => `无法同步：${reason}`,
  managePendingHint: '等待自动同步',
  abandonNote: '云同步设置与本机同步元数据会一并清除，已同步到云端的曲谱仍保留。',
  manageCloseSyncTitle: '关闭本设备云同步？',
  manageCloseSyncDescription: '关闭后停止自动同步；本机与云端的曲谱都会保留，再次开启时会先显示合并预览。',
  manageClearCloudTitle: '清空云端谱子',
  manageClearCloudDescription: '会删除云端所有谱子并关闭本设备云同步，本机曲谱保留。其他开启同步的设备会保留本机副本并转为仅本机。',
  manageClearCloudConfirmTitle: '确认清空云端谱子？',
  manageClearCloudConfirmBody: '云端副本将全部删除，本机曲谱不会受影响；其他设备下次同步后会把对应曲谱转为仅本机。',
  manageClearCloudAction: '清空云端谱子',
  manageClearCloudBusy: '正在清空…',
  manageClearCloudDone: '已清空云端谱子并关闭本设备同步。',
  manageDisableDone: '已关闭本设备云同步，云端曲谱保留。',
  manageReleaseDone: '已从云端移出，本机曲谱保留。',
  manageEnableHint: '云同步当前已关闭，请在「我的谱子」重新开启。',
  statusSyncError: '同步失败',
  cloudActionError: '操作失败，请稍后重试。',
  previewUploadLabel: '待上传',
  previewDownloadLabel: '云端待下载',
  previewUpdateLabel: '本机待更新',
  previewConflictLabel: '可能冲突',
  previewDeleteLabel: '本机已删除',
  syncError: '云同步失败，请稍后重试。',
  readLibraryError: '无法完整读取本机曲谱库，已暂停云同步以保护数据。请先恢复本机谱库。',
  enableError: '开启云同步失败，请重试。',
  clearError: '清空云端谱子失败，请重试。',
  releaseError: '移出云端失败，请重试。',
  uploadError: '同步到云端失败，请重试。',
  accountRequired: '请先登录社区账号。',
  unavailable: '云同步暂不可用。',
  formatTime: (ts: number) => {
    const date = new Date(ts);
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  },
} as const;
