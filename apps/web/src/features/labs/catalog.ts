import { RESULT_LAB_DESCRIPTION, RESULT_LAB_PATH, RESULT_LAB_TITLE } from '../recording-result-lab/config';
import { ARTWORK_STUDIO_DESCRIPTION, ARTWORK_STUDIO_PATH, ARTWORK_STUDIO_TITLE } from '../artwork-studio/config';
import { STAFF_LAB_DESCRIPTION, STAFF_LAB_PATH, STAFF_LAB_TITLE } from '../staff-lab/config';
import { SOLFEGE_LAB_DESCRIPTION, SOLFEGE_LAB_PATH, SOLFEGE_LAB_TITLE } from '../solfege-lab/config';
import { SINGING_LAB_DESCRIPTION, SINGING_LAB_PATH, SINGING_LAB_TITLE } from '../singing-lab/config';
import { CONFLICT_LAB_DESCRIPTION, CONFLICT_LAB_PATH, CONFLICT_LAB_TITLE } from '../conflict-lab/config';
import {
  COMPONENTS_LAB_DESCRIPTION,
  COMPONENTS_LAB_PATH,
  COMPONENTS_LAB_TITLE,
} from '../components-lab/config';
import { type LabCoverKind } from '../labs/LabCover';
import { ACCOMPANIMENT_DESCRIPTION, ACCOMPANIMENT_PATH, ACCOMPANIMENT_TITLE } from '../accompaniment/config';


export const categories = {
  MUSIC: '音乐与演奏',
  NOTATION: '乐谱与记谱',
  LEARN: '学习',
  LIBRARY: '曲库',
  DESIGN: '设计',
  LAYOUT: '布局',
  UI: '界面组件',
};

export interface Experiment {
  readonly path: string;
  readonly title: string;
  readonly description: string;
  readonly tag: keyof typeof categories;
  readonly cover: LabCoverKind;
  readonly capabilities?: readonly string[];
  readonly standalone?: boolean;
}

const experiments: readonly Experiment[] = [
  { path: '/classroom/', title: '简谱教室', description: '零基础学简谱、简谱符号大全、时值与五线谱对照，以及口琴、洞箫教室，示例可直接试听。', tag: 'LEARN', cover: 'classroom', standalone: true },
  { path: ACCOMPANIMENT_PATH, title: ACCOMPANIMENT_TITLE, description: ACCOMPANIMENT_DESCRIPTION, tag: 'MUSIC', cover: 'accompaniment' },
  { path: CONFLICT_LAB_PATH, title: CONFLICT_LAB_TITLE, description: CONFLICT_LAB_DESCRIPTION, tag: 'LIBRARY', cover: 'conflicts' },
  { path: SINGING_LAB_PATH, title: SINGING_LAB_TITLE, description: SINGING_LAB_DESCRIPTION, tag: 'MUSIC', cover: 'singing' },
  { path: SOLFEGE_LAB_PATH, title: SOLFEGE_LAB_TITLE, description: SOLFEGE_LAB_DESCRIPTION, tag: 'NOTATION', cover: 'solfege' },
  { path: COMPONENTS_LAB_PATH, title: COMPONENTS_LAB_TITLE, description: COMPONENTS_LAB_DESCRIPTION, tag: 'UI', cover: 'components' },
  { path: '/labs/reading', title: '五线谱视谱练习', description: '看谱认音，点击琴键作答，练习高音和低音谱表。', tag: 'MUSIC', cover: 'reading' },
  { path: STAFF_LAB_PATH, title: STAFF_LAB_TITLE, description: STAFF_LAB_DESCRIPTION, tag: 'NOTATION', cover: 'staff' },
  { path: ARTWORK_STUDIO_PATH, title: ARTWORK_STUDIO_TITLE, description: ARTWORK_STUDIO_DESCRIPTION, tag: 'DESIGN', cover: 'artwork' },
  { path: RESULT_LAB_PATH, title: RESULT_LAB_TITLE, description: RESULT_LAB_DESCRIPTION, tag: 'LAYOUT', cover: 'result' },
  { path: '/labs/instruments', title: '乐器跟谱', description: '跟着简谱试听、看指法，用麦克风练习口琴、洞箫和笛子的音准。', tag: 'MUSIC', cover: 'instruments' },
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
  return experiments.filter(({ tag, title, description, capabilities = [] }) => {
    if (category && category !== tag) return false;
    const text = [title, description, categories[tag], tag, ...capabilities].join(' ').toLowerCase();
    return terms.every(term => text.includes(term));
  });
}
