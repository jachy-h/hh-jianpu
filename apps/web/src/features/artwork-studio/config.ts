import type { ArtworkInstrument } from '../../components/Player/result-templates/artwork';

export const ARTWORK_STUDIO_PATH = '/labs/artwork-studio';
export const ARTWORK_STUDIO_TITLE = '插画工坊';
export const ARTWORK_STUDIO_DESCRIPTION = '低成本生成风格预览、确认、高清放大，并导入结算页箫插画池。';

export const ARTWORK_STUDIO_API_BASE = '/__artwork-studio';
export const COST_PREVIEW_PER_IMAGE = 16;
export const COST_ENHANCE_PER_IMAGE = 8;
export const MAX_STYLES = 9;
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_ARTWORK_PROMPT_LENGTH = 8000;
export const MIN_UPLOAD_LONG_EDGE = 1920;
export const TARGET_MASTER_SIZE = { width: 2160, height: 2880 } as const;
export const DEFAULT_EDGE_COLORS = ['#1b2333', '#0f131b'] as const;
export const STUDIO_STEP_LABELS = ['风格预览', '风格确认', '高清放大', '导入资源'] as const;

export const BATCH_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ARTWORK_ID_PATTERN = /^(?:xiao|harmonica|piano)-\d{2,}-[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

export interface ArtworkStyleInput {
  readonly slug: string;
  readonly name: string;
  readonly prompt: string;
}

export interface ArtworkInstrumentOption {
  readonly id: ArtworkInstrument;
  readonly label: string;
  readonly basePrompt: string;
  readonly manifestFile: string;
}

export const ARTWORK_INSTRUMENT_OPTIONS: readonly ArtworkInstrumentOption[] = [
  {
    id: 'xiao',
    label: '箫',
    manifestFile: 'xiaoArtworks.ts',
    basePrompt: '月夜场景中竖吹竹箫，人物姿态自然，3:4 竖构图，无文字、无水印、无边框。箫为竖吹的长箫，不是横笛。',
  },
  {
    id: 'harmonica',
    label: '口琴',
    manifestFile: 'harmonicaArtworks.ts',
    basePrompt: '月夜场景中吹奏口琴，人物姿态自然，3:4 竖构图，无文字、无水印、无边框。人物双手横持一把口琴贴近嘴唇演奏，口琴是小型长方形乐器。',
  },
  {
    id: 'piano',
    label: '钢琴',
    manifestFile: 'pianoArtworks.ts',
    basePrompt: '月夜场景中弹奏钢琴，人物姿态自然，3:4 竖构图，无文字、无水印、无边框。人物坐在钢琴前，双手在黑白琴键上弹奏。',
  },
];

export const DEFAULT_BASE_PROMPT = ARTWORK_INSTRUMENT_OPTIONS[0].basePrompt;

export function getArtworkInstrumentOption(instrument: ArtworkInstrument): ArtworkInstrumentOption {
  return ARTWORK_INSTRUMENT_OPTIONS.find(option => option.id === instrument) ?? ARTWORK_INSTRUMENT_OPTIONS[0];
}

export function getArtworkInstrumentLabel(instrument: ArtworkInstrument): string {
  return getArtworkInstrumentOption(instrument).label;
}

export function defaultBasePromptFor(instrument: ArtworkInstrument): string {
  return getArtworkInstrumentOption(instrument).basePrompt;
}

export function defaultBatchIdFor(instrument: ArtworkInstrument, date = new Date()): string {
  return `${formatBatchDate(date)}-${instrument}`;
}

export function artworkIdPatternFor(instrument: ArtworkInstrument): RegExp {
  return new RegExp(`^${instrument}-\\d{2,}-[a-z0-9]+(?:-[a-z0-9]+)*$`);
}

export function isArtworkIdForInstrument(id: string, instrument: ArtworkInstrument): boolean {
  return artworkIdPatternFor(instrument).test(id.trim());
}

export const SAMPLE_STYLES: readonly ArtworkStyleInput[] = [
  {
    slug: 'ink',
    name: '水墨写意',
    prompt: '中国传统水墨写意插画，宣纸质感，浓淡墨色晕染，大片留白。飞檐屋脊上，一位年轻古人侧身站立，长袍随风扬起，闭眼专注吹奏；身后一轮淡黄色满月，远处朦胧山影与松枝，几点淡墨飞鸟。笔触洒脱、气韵生动。',
  },
  {
    slug: 'gongbi',
    name: '青绿工笔',
    prompt: '中国传统青绿山水工笔重彩插画，精细金线勾勒，石青石绿与朱砂设色，绢本质感。月夜古建楼阁屋脊，一位年轻仕女侧身站立，衣袂飘逸，专注吹奏；远处层叠青绿山峦、祥云缭绕，一轮金色满月高悬。典雅华贵，细节精致。',
  },
  {
    slug: 'watercolor',
    name: '治愈水彩',
    prompt: '清新治愈系水彩绘本插画，柔和透明水彩晕染，暖橘粉与雾蓝夜色，纸张纹理明显，笔触松弛可爱。傍晚屋顶，一位披着橙色围巾的年轻人坐在屋脊上，双腿轻晃；天空中一轮圆圆的奶油色满月，远处小镇亮起暖黄灯火，几只小鸟飞过。温柔童话氛围。',
  },
  {
    slug: 'anime',
    name: '日系动画',
    prompt: '唯美日系动画电影风格插画，精致赛璐璐光影，通透的黄昏蓝紫天空与体积云，镜头光晕，细致背景美术。少女站在高处屋顶栏杆旁侧身而立，长发与裙摆随风飘扬，闭眼吹奏；巨大的明月悬在云海之上，远处城市灯火点点。电影感构图，光影层次丰富。',
  },
  {
    slug: 'woodblock',
    name: '套色木刻',
    prompt: '复古套色木刻版画风格海报，粗犷刀刻线条与色块套印质感，限色配色：靛蓝、朱红、米黄与墨黑，纸面肌理，装饰性云纹与几何化满月。中式飞檐屋脊上，一位人物剪影侧身站立；远处山峦层叠，松枝横斜，一轮巨大圆月占据画面。强烈平面构成与版画肌理。',
  },
  {
    slug: 'impasto',
    name: '厚涂油画',
    prompt: '厚涂数字油画插画，印象派笔触与丰富肌理，浓郁宝石蓝夜空与金色月光，色彩层次饱满。古风奇幻场景：一位身披暗红斗篷的年轻旅人站在残破石塔顶端，侧身吹奏一支细长的竖直竹箫；巨大金色满月贴近地平线，云海翻涌，远处悬浮山影与飞鸟，风起衣袂。史诗氛围，光影戏剧化。',
  },
];

export function formatBatchDate(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function suggestArtworkId(number: number, slug: string, instrument: ArtworkInstrument = 'xiao'): string {
  return `${instrument}-${String(Math.max(1, number)).padStart(2, '0')}-${slug}`;
}

export function nextNumberForStatus(
  status: { readonly nextArtworkNumber: number; readonly nextArtworkNumbers?: Partial<Record<ArtworkInstrument, number>> } | null,
  instrument: ArtworkInstrument,
): number {
  return status?.nextArtworkNumbers?.[instrument] ?? (instrument === 'xiao' ? status?.nextArtworkNumber : undefined) ?? 1;
}

export const ARTWORK_STUDIO_COPY = {
  backLink: '← 返回实验室',
  title: ARTWORK_STUDIO_TITLE,
  subtitle: '从低成本风格预览到结算页随机插画资源，全程在本机开发环境完成。',
  newBatch: '新建批次',
  serviceChecking: '正在检查本地服务与 MiniMax Design…',
  serviceUnavailable: '仅本地开发环境可用：请通过 pnpm dev 启动本地服务后再打开插画工坊。当前不会生成或写入任何文件。',
  gatewayConnected: (planName: string, credits: number) => `MiniMax Design 已连接${planName ? ` · ${planName}` : ''} · 剩余 ${credits} 积分`,
  gatewayDisconnected: (error: string) => `MiniMax Design 未就绪：${error}`,
  viewStudio: '插画制作',
  viewUpload: '直接上传',
  viewHistory: '历史插画',
  instrumentLabel: '目标乐器',
  instrumentChanged: (label: string) => `已切换目标乐器为「${label}」，已开始新的制作草稿。`,
  historyInstrumentAll: '全部',
  stepsAriaLabel: '插画制作步骤',
  stepNextImport: '下一步：导入结算页资源',
  step3NextHint: '放大完成后可进入下一步，把插画登记到结算页随机池。',
  uploadTitle: '直接上传插画与提示词',
  uploadDescription: '已有 3:4 竖版插画？直接上传图片并填写提示词，系统会转为 Web 资源、登记到结算页随机池，并保留提示词到历史插画。',
  uploadFileLabel: '选择插画图片',
  uploadFileHint: '支持 PNG / JPEG / WebP，3:4 竖构图，长边至少 1920px，不超过 25MB；转换后会生成 1440×1920 JPEG。',
  uploadNoFile: '还没有选择图片',
  uploadFileSelected: (name: string, width: number, height: number) => `${name} · ${width}×${height}`,
  uploadPromptLabel: '提示词',
  uploadPromptPlaceholder: '粘贴生成这张插画时使用的完整提示词…',
  uploadPromptHint: '提示词必填，不超过 8000 字；导入后可在「历史插画」中查看。',
  uploadIdHint: (instrumentLabel: string) => `资源 ID 默认按${instrumentLabel}的现有编号生成（前缀随乐器变化），可自行修改；仅支持小写字母、数字与短横线。`,
  uploadImportHint: '上传后会保存原图到本地批次目录，并生成 1440×1920 JPEG 写入结算页插画清单。',
  uploadSubmit: '上传并导入结算页',
  uploadSubmitting: '正在上传并导入…',
  uploadSampling: '正在采样边缘色…',
  uploadSuccess: (id: string) => `已导入为 ${id}，提示词与图片已写入结算页插画池。`,
  uploadTypeError: '仅支持 PNG、JPEG 或 WebP 图片。',
  uploadSizeError: '图片不能超过 25 MB。',
  uploadRatioError: '仅支持 3:4 竖构图插画（宽度 : 高度 = 3 : 4）。',
  uploadDimensionError: '插画长边至少需要 1920px，请上传更高清的图片。',
  uploadFileError: '无法读取这张图片，请重试。',
  piChecking: '正在检查本地 Pi…',
  piReady: (version: string) => `本地 Pi 已就绪${version ? ` · v${version}` : ''}`,
  piUnavailable: (error: string) => `本地 Pi 未就绪：${error}`,
  ideationTitle: '本地 Pi 风格构思',
  ideationDescription: '让本地 Pi 参考历史插画风格，围绕你的创作方向构思新的风格与提示词，再交给 MiniMax Design 生成预览。',
  ideationBriefLabel: '创作方向（可选）',
  ideationBriefPlaceholder: '例如：下一批更空灵治愈、适合春日夜晚，或偏中国神话与民俗装饰……',
  ideationCountLabel: '建议数量',
  ideationCountOption: (count: number) => `${count} 个风格`,
  ideateButton: '让本地 Pi 构思',
  ideating: '本地 Pi 正在构思…',
  ideationMeta: '本地 Pi 负责文字构思，不消耗 MiniMax 积分；采用后由现有流程生成预览。',
  ideasReady: (count: number) => `本地 Pi 建议了 ${count} 个风格，可选用后生成预览。`,
  ideasTitle: (count: number) => `风格建议（${count}）`,
  adoptIdea: '加入风格列表',
  adoptedIdea: '已加入',
  adoptAllIdeas: '全部加入',
  noStylesYet: '还没有风格：可以让本地 Pi 构思、填入示例风格，或手动添加。',
  historyTitle: '历史插画与提示词',
  historyDescription: '浏览结算页当前插画池与本地历史生成批次，查看每张插画对应的提示词。',
  historyPoolTitle: '插画池',
  historyPoolHint: (count: number) => `共 ${count} 张`,
  historyPoolEmpty: (label: string) => `${label}插画池暂无插画。`,
  historyFilterEmpty: (label: string) => `${label}暂无本地生成批次。`,
  historyBatchesTitle: '本地生成批次',
  historyBatchesRefresh: '刷新批次',
  historyBatchesLoading: '正在读取本地批次…',
  historyBatchesEmpty: '还没有本地生成批次；在「插画制作」生成预览并保存后，这里会看到完整记录。',
  historyBatchesUnavailable: '本地批次读取不可用：请通过 pnpm dev 启动本地服务后再查看历史批次；当前仍可浏览上面的插画池与提示词。',
  historyPromptLabel: '提示词',
  historyCopyPrompt: '复制提示词',
  historyPromptCopied: '已复制提示词',
  historyPromptCopyFailed: '复制失败，请手动选择文本复制。',
  historyOriginalNote: '原始素材，无生成提示词记录。',
  historyBasePromptLabel: '统一题材提示词',
  historyFullPromptLabel: '完整合成提示词',
  historyStylePromptLabel: '风格提示词',
  historyBatchUpdated: (value: string) => `更新于 ${value}`,
  historyStatusAdopted: '已采用',
  historyStatusUpscaled: '已放大',
  historyStatusImported: '已导入',
  historyStatusDraft: '未采用',
  historyEmptyImage: '暂无预览图',
  batchLoaded: (batchId: string) => `已载入批次 ${batchId}`,
  batchReset: '已新建未保存批次，可填写风格后生成。',
  previewModelHint: '预览固定使用 Design Image 2 · 3:4 · 1K · low',
  costPreview: (count: number) => `约 ${count} × ${COST_PREVIEW_PER_IMAGE} = ${count * COST_PREVIEW_PER_IMAGE} 积分`,
  costEnhance: (count: number) => `约 ${count} × ${COST_ENHANCE_PER_IMAGE} = ${count * COST_ENHANCE_PER_IMAGE} 积分`,
  batchRootHint: (root: string) => `本地产物保存在 ${root}/<批次>/（preview、masters、batch.json）`,
  step1Title: '1. 批次与风格预览',
  step1Description: '填写统一题材与风格列表，生成 864×1152 低成本预览。统一题材会自动追加到每条风格提示词末尾。',
  batchIdLabel: '批次 ID',
  batchIdPlaceholder: '例如 2026-12-17 或 2026-12-17-night',
  basePromptLabel: '统一题材提示词',
  stylesLegend: '风格列表（1–9 个）',
  styleNameLabel: '风格名称',
  styleSlugLabel: '风格标识（英文 slug）',
  stylePromptLabel: '风格提示词',
  addStyle: '添加风格',
  removeStyle: '删除',
  fillSamples: '填入示例风格（6 个）',
  generatePreviews: '生成预览',
  generatingPreviews: '正在生成预览…',
  previewingHint: '生成过程中请保持本页打开；每张约需 20–60 秒。',
  step2Title: '2. 风格确认',
  step2Description: '查看预览图，切换「采用 / 不采用」。只有采用项会进入高清放大。',
  noPreviews: '还没有预览图，请先在上方生成风格预览。',
  adopt: '采用',
  adopted: '已采用 · 点击取消',
  reject: '不采用',
  rejected: '未采用',
  viewOriginal: '查看原图',
  retryPreview: '重新生成',
  previewFailed: '生成失败',
  enhanceSelected: '高清放大已确认',
  enhancing: '正在放大…',
  step3Title: '3. 高清放大',
  step3Description: '将已采用的预览图通过 MediaKit 高清放大到 2160×2880，不重绘内容。',
  noConfirmed: '还没有已采用的风格，请先在上方确认。',
  enhanced: '已放大',
  notEnhanced: '待放大',
  viewMaster: '查看放大稿',
  retryEnhance: '重新放大',
  masterReady: '放大完成 · 2160×2880',
  step4Title: '4. 导入结算页资源',
  step4Description: '编辑资源 ID、展示名称与明信片边缘色，导入后生成 1440×1920 JPEG 并自动登记到结算页随机池。',
  noMasters: '还没有放大完成的插画。',
  artworkIdLabel: '资源 ID',
  artworkLabel: '展示名称',
  edgeTopLabel: '上边缘色',
  edgeBottomLabel: '下边缘色',
  resampleColors: '重新采样边缘色',
  importing: '正在导入…',
  importButton: '导入到结算页',
  imported: '已导入',
  openResultLab: '去结算展示 Lab ↗',
  importedLink: '去结算展示 Lab 预览新插画 ↗',
  importSnippetHint: (manifestFile: string) => `导入完成后会写入 result-templates/artworks/ 与 ${manifestFile}，并自动进入该乐器的插画池与历史插画。`,
  waitingService: '等待本地服务…',
  retryStatus: '重新检查本地服务',
  readingBatch: '正在读取最近批次…',
  busyLocked: '当前操作进行中，请稍候…',
  validationErrors: {
    batchId: '批次 ID 只能包含小写字母、数字和短横线，且以字母或数字开头（不超过 64 位）。',
    noStyles: '至少添加一个风格。',
    tooManyStyles: '最多添加 9 个风格。',
    styleName: '请填写风格名称（不超过 40 个字符）。',
    styleSlug: '风格标识只能包含小写字母、数字和短横线，例如 ink。',
    duplicateSlug: '风格标识不能重复。',
    stylePrompt: '请填写风格提示词。',
    basePrompt: '请填写统一题材提示词。',
    artworkId: '资源 ID 需形如 xiao-09-ink（前缀随乐器变化）。',
    artworkIdEmpty: '请填写资源 ID。',
    artworkIdRequiredFor: (instrument: string) => `请填写资源 ID，例如 ${instrument}-09-upload。`,
    artworkIdInvalid: (value: string) => `资源 ID「${value}」格式不正确：需形如 乐器-09-标识（至少两位编号 + 小写字母、数字与短横线）。`,
    artworkIdInvalidFor: (value: string, instrument: string) => `资源 ID「${value}」格式不正确：${instrument} 需形如 ${instrument}-09-upload（${instrument}-至少两位编号-小写字母、数字与短横线）。`,
    duplicateArtworkId: '资源 ID 不能重复。',
    label: '请填写展示名称（不超过 40 个字符）。',
    edgeColorsInvalid: '明信片边缘色需为 #rrggbb 格式。',
    prompt: '请填写提示词（不超过 8000 个字符）。',
  },
  fallbackError: '操作失败，请稍后重试。',
  resultsSummary: (successCount: number, total: number) => `完成 ${successCount} / ${total}`,
  importedNotice: (count: number) => `已导入 ${count} 张插画，刷新后即可在结算页随机池中使用。`,
  loadingLatest: '载入最近批次',
} as const;
