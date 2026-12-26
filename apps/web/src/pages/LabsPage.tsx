import { LabHeader } from '../components/Labs/LabHeader';
import { Badge } from '../components/ui/shadcn';
import React from 'react';
import { Link } from 'react-router-dom';
import { LabCover } from '../features/labs/LabCover';
import { categories, filterExperiments, type Experiment } from '../features/labs/catalog';
import { LABS_BETA_LABEL, LABS_EXPERIMENT_NOTE } from '../features/labs/config';
import './labs.css';

const ExperimentItem: React.FC<{ experiment: Experiment }> = ({ experiment }) => {
  const content = (
    <>
      <LabCover kind={experiment.cover} />
      <span className="labs-item-body">
        <span className="labs-item-meta">
          <Badge>{experiment.tag}</Badge>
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

const LabsPage: React.FC = () => {
  const [category, setCategory] = React.useState('');
  const [query, setQuery] = React.useState('');
  const results = filterExperiments(category, query);

  return (
    <main className="lab-shell labs-page labs-gallery-page">
      <LabHeader home title="实验室" description="探索曲谱、音色和练习工具。" />
      <section className="labs-content lab-body">
        <p className="labs-experiment-note">
          <span className="labs-experiment-badge">{LABS_BETA_LABEL}</span>
          <span>{LABS_EXPERIMENT_NOTE}</span>
        </p>
        <div className="labs-tools">
          <div role="group" aria-label="实验分类" className="labs-filters">
            {Object.entries({ '': '全部', ...categories }).map(([key, label]) => (
              <button type="button" key={key} aria-pressed={category === key} onClick={() => setCategory(key)}>
                {label}
              </button>
            ))}
          </div>
          <input
            type="search"
            aria-label="搜索实验"
            placeholder="搜索名称、描述或分类"
            value={query}
            onChange={event => setQuery(event.target.value)}
          />
          <span role="status">{results.length} 项</span>
        </div>
        {results.length ? (
          <div className="labs-list labs-gallery" aria-label="实验项目">
            {results.map(experiment => <ExperimentItem experiment={experiment} key={experiment.path} />)}
          </div>
        ) : (
          <div className="labs-empty">
            <p>没有符合条件的实验</p>
            <button type="button" onClick={() => { setQuery(''); setCategory(''); }}>清除筛选</button>
          </div>
        )}
      </section>
    </main>
  );
};

export default LabsPage;
