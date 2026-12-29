import type { LabCoverKind } from './LabCover';

export const categories = {
  MUSIC: '音乐与演奏',
  NOTATION: '乐谱与记谱',
  LEARN: '学习',
  LIBRARY: '曲库',
  DESIGN: '设计',
  LAYOUT: '布局',
  UI: '界面组件',
} as const;

export interface LabExperiment {
  readonly path: string;
  readonly title: string;
  readonly description: string;
  readonly tag: keyof typeof categories;
  readonly cover: LabCoverKind;
  readonly capabilities?: readonly string[];
  readonly standalone?: boolean;
}

/**
 * 实验室画廊条目：供 LabsPage 与构建期静态画廊共用。
 * 文案保持为纯数据，避免 Node 构建脚本导入带图片/样式依赖的实验模块。
 */
export const LAB_EXPERIMENTS: readonly LabExperiment[] = [
  { path: '/classroom/', title: '简谱教室', description: '零基础学简谱、简谱符号大全、时值与五线谱对照，以及口琴、洞箫教室，示例可直接试听。', tag: 'LEARN', cover: 'classroom', standalone: true },
  { path: '/labs/recording-enhancement', title: '声音增强', description: '选择练习录音，对比原声与美化效果，下载增强后的 WAV 文件。', tag: 'MUSIC', cover: 'enhancement' },
  { path: '/labs/video', title: '制作视频', description: '剪辑演奏视频，叠加简谱，边听边标记翻页，直接在浏览器导出竖屏、横屏或方形 MP4。', tag: 'MUSIC', cover: 'video' },
  { path: '/labs/accompaniment', title: '一键伴奏', description: '选一段旋律，听古筝、古琴、钢琴和古典吉他的四种伴奏。', tag: 'MUSIC', cover: 'accompaniment' },
  { path: '/labs/conflicts', title: '冲突对比', description: '并排比较本地曲谱的原版与冲突副本，核对标题和谱文差异。', tag: 'LIBRARY', cover: 'conflicts' },
  { path: '/labs/sing-score', title: '唱谱', description: '选择真人采样或合成人声，按原谱音高和节奏唱出 do、re、mi。', tag: 'MUSIC', cover: 'singing' },
  { path: '/labs/solfege', title: '唱名与节奏', description: '看着唱名识谱，沿着节奏线数拍。', tag: 'NOTATION', cover: 'solfege' },
  { path: '/labs/components', title: '全局组件', description: '集中预览 Tooltip、弹窗、下拉选择、标签输入与加载状态等通用组件。', tag: 'UI', cover: 'components' },
  { path: '/labs/reading', title: '五线谱视谱练习', description: '看谱认音，点击琴键作答，练习高音和低音谱表。', tag: 'MUSIC', cover: 'reading' },
  { path: '/labs/staff', title: '五线谱', description: '把单声部简谱显示为五线谱，试听旋律并对照音级。', tag: 'NOTATION', cover: 'staff' },
  { path: '/labs/artwork-studio', title: '插画工坊', description: '低成本生成风格预览、确认、高清放大，并导入结算页箫插画池。', tag: 'DESIGN', cover: 'artwork' },
  { path: '/labs/recording-result', title: '结算展示', description: '试排练习明信片，调整布局、插画和谱面，并下载实际效果。', tag: 'LAYOUT', cover: 'result' },
  { path: '/labs/instruments', title: '乐器跟谱', description: '跟着简谱试听、看指法，用麦克风练习口琴、洞箫、笛子和口哨的音准；还能引导定调、测试口哨音域并按自己的吹奏进度跟练。', tag: 'MUSIC', cover: 'instruments' },
  { path: '/labs/transpose', title: '移调与调号转换', description: '比较升调、降调与保持音高的调号转换。', tag: 'NOTATION', cover: 'transpose' },
  { path: '/labs/folk', title: '民乐符号', description: '点选音符，标注弓法、指法和演奏技法，试听轻奏与重音。', tag: 'MUSIC', cover: 'folk' },
  { path: '/labs/timbres', title: '音色', description: '选择本地曲谱，试听钢琴、口琴、古典吉他和小提琴。', tag: 'MUSIC', cover: 'timbres' },
  { path: '/labs/recognition', title: '图片识谱', description: '粘贴或拖入简谱图片，用 Docker 在本机运行识谱容器完成转写。', tag: 'NOTATION', cover: 'recognition' },
  { path: '/labs/layout', title: '曲谱排版', description: '调节自然、对齐与时值排版参数，实时预览并复制配置。', tag: 'NOTATION', cover: 'layout' },
  { path: '/labs/beat-visualizer', title: '节拍可视化', description: '探索节拍、节奏与动态视觉的关系。', tag: 'MUSIC', cover: 'beat' },
  { path: '/labs/music-symbol', title: '音符符号', description: '基于 SMuFL 与 Bravura 的六种基本音符展示组件。', tag: 'NOTATION', cover: 'symbol' },
];

export function filterExperiments(category: string, query: string) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return LAB_EXPERIMENTS.filter(({ tag, title, description, capabilities = [] }) => {
    if (category && category !== tag) return false;
    const text = [title, description, categories[tag], tag, ...capabilities].join(' ').toLowerCase();
    return terms.every(term => text.includes(term));
  });
}
