import { Badge, Button, Input } from '../components/ui/shadcn';
import { LabHeader } from '../components/Labs/LabHeader';
import React from 'react';
import { Link } from 'react-router-dom';
import { LabCover } from '../features/labs/LabCover';
import { categories, filterExperiments, type Experiment } from '../features/labs/catalog';
import { LABS_BETA_LABEL, LABS_EXPERIMENT_NOTE } from '../features/labs/config';
import { LAB_EXPERIMENTS, NEW_LAB_BADGE_CLASS } from '../features/labs/gallery';
import { markExperimentSeen, readSeenExperiments, SEEN_EXPERIMENTS_KEY } from '../features/labs/seenExperiments';
import './labs.css';

const ExperimentItem: React.FC<{
  experiment: Experiment;
  isNew: boolean;
  onOpen: (path: string) => void;
}> = ({ experiment, isNew, onOpen }) => {
  const content = (
    <>
      <LabCover kind={experiment.cover} />
      <span className="labs-item-body">
        <span className="labs-item-meta">
          <span className="labs-tag">{categories[experiment.tag]}</span>
        </span>
        <span className="labs-title flex flex-wrap items-center gap-2">
          {experiment.title}
          {isNew && <Badge className={NEW_LAB_BADGE_CLASS}>NEW</Badge>}
        </span>
        <span className="labs-description">{experiment.description}</span>
        {experiment.capabilities?.length ? (
          <span className="labs-capabilities" aria-label="识谱能力">
            {experiment.capabilities.map(capability => <span key={capability}>{capability}</span>)}
          </span>
        ) : null}
        <span className="labs-item-footer">
          <span>进入实验</span>
          <span className="labs-arrow" aria-hidden="true">↗</span>
        </span>
      </span>
    </>
  );

  return (
    <Link className="labs-item" to={experiment.path} reloadDocument={experiment.standalone}
      onClick={() => onOpen(experiment.path)} onAuxClick={event => { if (event.button === 1) onOpen(experiment.path); }}>
      {content}
    </Link>
  );
};

const LabsPage: React.FC = () => {
  const [category, setCategory] = React.useState('');
  const [query, setQuery] = React.useState('');
  const results = filterExperiments(category, query);
  const [seen, setSeen] = React.useState(readSeenExperiments);
  React.useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (event.key === SEEN_EXPERIMENTS_KEY || event.key === null) setSeen(readSeenExperiments());
    };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);
  const newPaths = new Set(LAB_EXPERIMENTS.filter(experiment => !seen.includes(experiment.path)).map(experiment => experiment.path));
  const newCategories = new Set<string>(LAB_EXPERIMENTS.filter(experiment => newPaths.has(experiment.path)).map(experiment => experiment.tag));

  return (
    <main className="lab-shell hh-panel-enter labs-page labs-gallery-page">
      <LabHeader home title="实验室" description="探索曲谱、音色和练习工具。" />
      <section className="labs-content lab-body">
        <p className="labs-experiment-note">
          <span className="labs-experiment-badge">{LABS_BETA_LABEL}</span>
          <span>{LABS_EXPERIMENT_NOTE}</span>
        </p>
        <div className="labs-tools">
          <div role="group" aria-label="实验分类" className="labs-filters">
            {Object.entries({ '': '全部', ...categories }).map(([key, label]) => (
              <Button variant="outline" className="relative rounded-full max-md:min-h-10 aria-pressed:bg-selection aria-pressed:text-link aria-pressed:border-select-border" type="button" key={key} aria-pressed={category === key} onClick={() => setCategory(key)}>
                {label}
                {newCategories.has(key) && <Badge className={`${NEW_LAB_BADGE_CLASS} pointer-events-none absolute -right-1 -top-2 px-1 py-0 text-[9px] leading-tight`}>NEW</Badge>}
              </Button>
            ))}
          </div>
          <Input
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
            {results.map(experiment => <ExperimentItem experiment={experiment} key={experiment.path} isNew={newPaths.has(experiment.path)}
              onOpen={path => setSeen(markExperimentSeen(path))} />)}
          </div>
        ) : (
          <div className="labs-empty">
            <p>没有符合条件的实验</p>
            <Button variant="unstyled" type="button" onClick={() => { setQuery(''); setCategory(''); }}>清除筛选</Button>
          </div>
        )}
      </section>
    </main>
  );
};

export default LabsPage;
