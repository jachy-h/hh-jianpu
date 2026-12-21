import type { SelectOption } from '../../components/ui';

export const COMPONENTS_LAB_PATH = '/labs/components';
export const COMPONENTS_LAB_TITLE = '全局组件';
export const COMPONENTS_LAB_DESCRIPTION = '集中预览 Tooltip、弹窗、下拉选择、标签输入与加载状态等通用组件。';

export type ComponentsLayoutOption = 'natural' | 'aligned' | 'time' | 'legacy';

export const COMPONENTS_LAB_SELECT_OPTIONS: readonly SelectOption<ComponentsLayoutOption>[] = [
  { value: 'natural', label: '自然排版', hint: '按音符密度自然分行' },
  { value: 'aligned', label: '对齐排版', hint: '每行小节等宽对齐' },
  { value: 'time', label: '时值排版', hint: '按拍数均匀分布' },
  { value: 'legacy', label: '旧版排版（停用）', disabled: true },
];

export const COMPONENTS_LAB_TOOLTIP_PLACEMENTS = [
  { placement: 'top', label: '上方提示' },
  { placement: 'bottom', label: '下方提示' },
  { placement: 'left', label: '左侧提示' },
  { placement: 'right', label: '右侧提示' },
] as const;

export const COMPONENTS_LAB_BUTTON_VARIANTS = [
  { variant: 'primary', label: '播放', tip: '开始播放当前曲谱' },
  { variant: 'secondary', label: '保存', tip: '保存到我的谱子' },
  { variant: 'ghost', label: '更多', tip: '查看其他操作' },
  { variant: 'danger', label: '删除', tip: '删除后不可恢复' },
  { variant: 'nude', label: '纯按钮', tip: '不使用统一按钮底色' },
] as const;

export const COMPONENTS_LAB_BUTTON_SIZES = [
  { size: 'sm', label: '小号' },
  { size: 'md', label: '中号' },
  { size: 'lg', label: '大号' },
] as const;

export const COMPONENTS_LAB_TAG_INITIAL = ['古风', '练习曲'] as const;
export const COMPONENTS_LAB_TAG_SUGGESTIONS = ['古风', '民乐', '练习曲', '轻音乐', '儿歌'] as const;
export const COMPONENTS_LAB_TAG_MATCHES = ['竹笛', '口琴', '洞箫'] as const;
export const COMPONENTS_LAB_TAG_MAX_TAGS = 5;
export const COMPONENTS_LAB_TAG_MAX_LENGTH = 20;

export const COMPONENTS_LAB_COPY = {
  kicker: 'UI / SHARED COMPONENTS',
  heading: '全局组件',
  intro: '集中预览项目内共用的交互组件与状态样式。每一节都可以直接操作，检查悬停、聚焦、点击与禁用表现。',
  initialAction: '等待操作',
  lastActionPrefix: '最近操作',
  sections: {
    tooltip: {
      title: 'Tooltip',
      caption: 'FLOATING UI / PORTAL',
      description: '统一悬浮提示通过 Portal 挂载，自动翻转与避让；支持四个方向、深浅主题、点击触发与可移入气泡。',
      interactiveLabel: '可移入气泡',
      interactiveContent: '气泡内容支持富文本与操作，例如查看帮助或跳转到曲谱说明。',
      clickLabel: '点击触发',
      clickContent: '再次点击或点击空白处收起',
      lightLabel: '浅色主题',
      lightContent: '深色背景上使用浅色气泡',
    },
    buttonTip: {
      title: 'ButtonTip & TextTip',
      caption: 'COMPATIBILITY LAYER',
      description: '保留原有调用方式的兼容组件，内部统一走 Tooltip。',
      textTipContent: 'TextTip 沿用纯文字节点，不额外包裹元素',
    },
    modal: {
      title: 'Modal',
      caption: 'DIALOG / OVERLAY',
      description: '统一弹窗封装焦点约束、Escape 关闭、遮罩点击与回车确认；dialog 变体可按需开启空格确认。dialog 变体使用原生 <dialog>，overlay 变体用于需要自定义层叠动效的场景。',
      dialog: {
        openLabel: '打开 dialog 弹窗',
        title: '保存修改',
        body: '原生 dialog 自带焦点约束与顶层显示，按回车可执行主操作。',
        confirmLabel: '确认保存',
        cancelLabel: '取消',
      },
      overlay: {
        openLabel: '打开 overlay 弹窗',
        title: '自定义遮罩弹窗',
        body: 'overlay 变体使用自绘遮罩，适合与页面层叠动效配合。',
        confirmLabel: '知道了',
        cancelLabel: '关闭',
      },
    },
    select: {
      title: 'Select',
      caption: 'ACCESSIBLE LISTBOX',
      description: '自绘下拉选择，支持方向键、Home/End、Enter/Space、Escape 与首字母跳转；提供浅色与深色主题。',
      lightLabel: '浅色 · 中号',
      darkLabel: '深色 · 小号',
      valuePrefix: '当前选择',
    },
    tag: {
      title: 'Tag',
      caption: 'FLAT TICKET',
      description: '普通文字加细描边：透明底、细描边，与标签文字同字号同字重同颜色的 # / + 前缀；展示、可点击添加、可移除与禁用共用同一结构。',
      removable: '古风',
      addable: '民乐',
      disabled: '已达上限',
      addActionPrefix: '添加标签',
    },
    tagInput: {
      title: 'TagInput',
      caption: 'TAGS / SUGGESTIONS',
      description: '回车、空格、逗号或失焦确认标签；输入框为空时按退格删除最后一个。',
      label: '曲谱标签',
      placeholder: '输入标签后回车',
      hint: '最多 5 个标签，每个 1–20 个字符；输入时会实时搜索已有标签。',
      invalidMessage: '标签不能重复、不能为空，且最多 5 个、每个不超过 20 个字符。',
      suggestionsLabel: '推荐',
      matchesLabel: '已有标签',
      matchesEmptyMessage: '没有匹配的已有标签',
      removeLabel: (tag: string) => `移除标签 ${tag}`,
      addLabel: (tag: string) => `添加标签 ${tag}`,
    },
    receipt: {
      title: 'ReceiptPopover',
      caption: 'TICKET / FLOATING',
      description: '小票风格的 Popover：全局 Tooltip 负责定位与交互，Receipt 呈现奶油纸底、上下锯齿撕口与虚线分隔。',
      sampleTitle: 'Crew',
      sampleMeta: '#',
      sampleNames: 'Jachy、Amy、张三 等 12 人练习过',
      sampleFooterLabel: '最近一次',
      sampleFooterTime: '2026-12-19 14:30',
      sampleFooterSuffix: '练习',
      popoverTitle: '全曲',
      popoverRows: [
        { label: '完成度', value: '80%' },
        { label: '音准', value: '93' },
        { label: '总分', value: '74' },
      ],
      previewLabel: '静态预览',
      popoverLabel: '打开小票 Popover',
    },
    loading: {
      title: 'LoadingState & LoadingDialog',
      caption: 'PROGRESS / FEEDBACK',
      description: '统一的加载状态展示，支持面板内占位、整页遮罩与轻量加载弹窗。',
      panelLabel: '正在加载曲谱…',
      overlayLabel: '正在打开编辑器…',
      overlayAction: '预览整页遮罩（1.4 秒后自动结束）',
      dialogOpenLabel: '打开加载弹窗',
    },
  },
} as const;
