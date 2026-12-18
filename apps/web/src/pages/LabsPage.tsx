import React from 'react';
import { Link } from 'react-router-dom';
import { RESULT_LAB_DESCRIPTION, RESULT_LAB_PATH, RESULT_LAB_TITLE } from '../features/recording-result-lab/config';
import { ARTWORK_STUDIO_DESCRIPTION, ARTWORK_STUDIO_PATH, ARTWORK_STUDIO_TITLE } from '../features/artwork-studio/config';
import { STAFF_LAB_DESCRIPTION, STAFF_LAB_PATH, STAFF_LAB_TITLE } from '../features/staff-lab/config';
import {
  DIFFICULTY_LAB_DESCRIPTION,
  DIFFICULTY_LAB_PATH,
  DIFFICULTY_LAB_TITLE,
} from '../features/difficulty-lab/config';
import { LabCover, type LabCoverKind } from '../features/labs/LabCover';
import './labs.css';

interface Experiment {
  readonly path: string;
  readonly number: string;
  readonly title: string;
  readonly description: string;
  readonly tag: string;
  readonly cover: LabCoverKind;
  readonly capabilities?: readonly string[];
  readonly external?: boolean;
}

const experiments: readonly Experiment[] = [
  { path: DIFFICULTY_LAB_PATH, number: '14', title: DIFFICULTY_LAB_TITLE, description: DIFFICULTY_LAB_DESCRIPTION, tag: 'MUSIC', cover: 'difficulty' },
  { path: STAFF_LAB_PATH, number: '13', title: STAFF_LAB_TITLE, description: STAFF_LAB_DESCRIPTION, tag: 'NOTATION', cover: 'staff' },
  { path: ARTWORK_STUDIO_PATH, number: '12', title: ARTWORK_STUDIO_TITLE, description: ARTWORK_STUDIO_DESCRIPTION, tag: 'DESIGN', cover: 'artwork' },
  { path: RESULT_LAB_PATH, number: '11', title: RESULT_LAB_TITLE, description: RESULT_LAB_DESCRIPTION, tag: 'LAYOUT', cover: 'result' },
  { path: '/labs/instruments', number: '10', title: '乐器跟谱', description: '跟着简谱试听、看指法，用麦克风练习口琴和洞箫的音准。', tag: 'MUSIC', cover: 'instruments' },
  { path: '/labs/transpose', number: '09', title: '移调与调号转换', description: '比较升调、降调与保持音高的调号转换。', tag: 'NOTATION', cover: 'transpose' },
  { path: '/labs/timbres', number: '08', title: '音色', description: '选择本地曲谱，试听钢琴、口琴、古典吉他和小提琴。', tag: 'MUSIC', cover: 'timbres' },
  { path: '/labs/recognition', number: '07', title: '图片识谱', description: '粘贴或拖入简谱图片，用 Docker 在本机运行识谱容器完成转写。', tag: 'NOTATION', cover: 'recognition' },
  { path: '/labs/layout', number: '03', title: '曲谱排版', description: '调节自然、对齐与时值排版参数，实时预览并复制配置。', tag: 'NOTATION', cover: 'layout' },
  { path: '/labs/beat-visualizer', number: '01', title: '节拍可视化', description: '探索节拍、节奏与动态视觉的关系。', tag: 'MUSIC', cover: 'beat' },
  { path: '/labs/magnetic-arc-menu', number: '02', title: '磁吸弧形菜单', description: '体验沿弧线展开、随指针轻盈响应的操作菜单。', tag: 'INTERACTION', cover: 'magnetic' },
  { path: '/labs/music-symbol', number: '04', title: '音符符号', description: '基于 SMuFL 与 Bravura 的六种基本音符展示组件。', tag: 'NOTATION', cover: 'symbol' },
];

const ExperimentItem: React.FC<{ experiment: Experiment }> = ({ experiment }) => {
  const content = (
    <>
      <LabCover kind={experiment.cover} />
      <span className="labs-item-body">
        <span className="labs-item-meta">
          <span className="labs-number">{experiment.number}</span>
          <span className="labs-tag">{experiment.tag}</span>
        </span>
        <span className="labs-title">{experiment.title}</span>
        <span className="labs-description">{experiment.description}</span>
        {experiment.capabilities?.length ? (
          <span className="labs-capabilities" aria-label="识谱能力">
            {experiment.capabilities.map(capability => <span key={capability}>{capability}</span>)}
          </span>
        ) : null}
        <span className="labs-item-footer">
          <span>{experiment.external ? '打开外部实验' : '进入实验'}</span>
          <span className="labs-arrow" aria-hidden="true">↗</span>
        </span>
      </span>
    </>
  );

  if (experiment.external) {
    return (
      <a
        className="labs-item"
        href={experiment.path}
        target="_blank"
        rel="noopener noreferrer"
        key={experiment.path}
        aria-label={`${experiment.title}（在新标签页打开）`}
      >
        {content}
      </a>
    );
  }

  return (
    <Link className="labs-item" to={experiment.path} key={experiment.path}>
      {content}
    </Link>
  );
};

const LabsPage: React.FC = () => (
  <main className="labs-page labs-gallery-page">
    <header className="labs-header"><Link to="/">← 返回首页</Link><span>HH JIANPU / LABS</span></header>
    <section className="labs-content">
      <div className="labs-intro"><p>EXPERIMENTS &amp; IDEAS</p><h1>实验室<span> / Labs</span></h1><div>一些正在探索的想法。<br />从音乐到交互，欢迎随意体验。</div></div>
      <div className="labs-list labs-gallery" aria-label="实验项目">
        {experiments.map(experiment => <ExperimentItem experiment={experiment} key={experiment.path} />)}
      </div>
    </section>
    <footer className="labs-footer"><span>MAKE ROOM FOR PLAY</span><span>实验进行中 · {String(experiments.length).padStart(2, '0')}</span></footer>
  </main>
);
export default LabsPage;
