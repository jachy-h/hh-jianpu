import React from 'react';
import { Link } from 'react-router-dom';
import './labs.css';

interface Experiment {
  readonly path: string;
  readonly number: string;
  readonly title: string;
  readonly description: string;
  readonly tag: string;
  readonly capabilities?: readonly string[];
  readonly external?: boolean;
}

const webExperiments: readonly Experiment[] = [
  { path: '/labs/recognition', number: '07', title: '图片识谱', description: '云端 AI 复制 Prompt 转写，或用 Docker 在本机运行识谱容器。', tag: 'NOTATION', capabilities: ['云识谱', '本地识谱'] },
  { path: '/labs/layout', number: '03', title: '曲谱排版', description: '对比字号、排版模式与谱面间距。', tag: 'NOTATION' },
  { path: '/labs/beat-visualizer', number: '01', title: '节拍可视化', description: '探索节拍、节奏与动态视觉的关系。', tag: 'MUSIC' },
  { path: '/labs/beat-visualizer-3d/', number: '05', title: '三维微缩世界', description: '低多边形飞岛、跳跃小球与节拍音频组成的独立 3D 页面。', tag: '3D', external: true },
  { path: '/labs/beat-curves', number: '06', title: '起伏趋势', description: '把三维世界的五种起伏预设展开成可读的趋势曲线。', tag: 'MOTION' },
  { path: '/labs/magnetic-arc-menu', number: '02', title: '磁吸弧形菜单', description: '体验沿弧线展开、随指针轻盈响应的操作菜单。', tag: 'INTERACTION' },
  { path: '/labs/music-symbol', number: '04', title: '音符符号', description: '基于 SMuFL 与 Bravura 的六种基本音符展示组件。', tag: 'NOTATION' },
];

const experiments = import.meta.env.MODE === 'desktop'
  ? webExperiments.filter(experiment => experiment.path !== '/labs/recognition')
  : webExperiments;

const ExperimentItem: React.FC<{ experiment: Experiment }> = ({ experiment }) => {
  const content = (
    <>
      <span className="labs-number">{experiment.number}</span>
      <span className="labs-item-main">
        <span className="labs-title">{experiment.title}</span>
        <span className="labs-description">{experiment.description}</span>
        {experiment.capabilities?.length ? (
          <span className="labs-capabilities" aria-label="识谱能力">
            {experiment.capabilities.map(capability => <span key={capability}>{capability}</span>)}
          </span>
        ) : null}
      </span>
      <span className="labs-tag">{experiment.tag}</span>
      <span className="labs-arrow" aria-hidden="true">↗</span>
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
  <main className="labs-page">
    <header className="labs-header"><Link to="/">← 返回首页</Link><span>HH JIANPU / LABS</span></header>
    <section className="labs-content">
      <div className="labs-intro"><p>EXPERIMENTS &amp; IDEAS</p><h1>实验室<span> / Labs</span></h1><div>一些正在探索的想法。<br />从音乐到交互，欢迎随意体验。</div></div>
      <div className="labs-list" aria-label="实验项目">
        {experiments.map(experiment => <ExperimentItem experiment={experiment} key={experiment.path} />)}
      </div>
    </section>
    <footer className="labs-footer"><span>MAKE ROOM FOR PLAY</span><span>实验进行中 · {String(experiments.length).padStart(2, '0')}</span></footer>
  </main>
);
export default LabsPage;
