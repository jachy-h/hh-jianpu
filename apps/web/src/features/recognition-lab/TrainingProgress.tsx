import React, { useEffect, useRef, useState } from 'react';

interface ModelVersion {
  readonly name: string | null;
  readonly hash: string | null;
}

interface Run {
  readonly id: string;
  readonly task: 'train' | 'eval' | 'compare';
  readonly dataset?: string;
  readonly split?: 'train' | 'validation' | 'test' | 'regression';
  readonly output?: string;
  readonly status: 'running' | 'done' | 'failed' | 'interrupted';
  readonly phase: string;
  readonly phases?: readonly string[];
  readonly done?: number | null;
  readonly total?: number | null;
  readonly unit?: 'pages' | 'tiles';
  readonly updatedAt: number;
  readonly model?: ModelVersion | null;
  readonly dataHash?: string;
  readonly error?: string;
  readonly examples?: { readonly synthetic: number; readonly confirmed: number; readonly seed: number };
  readonly metrics?: { readonly pages: number; readonly correct: number; readonly measures: number };
  readonly comparison?: {
    readonly pages: number;
    readonly baseline: number;
    readonly baselineModel?: ModelVersion | null;
    readonly candidate: number;
    readonly measures: number;
    readonly fixed: number;
    readonly regressed: number;
    readonly baselineMs: number | null;
    readonly candidateMs: number | null;
    readonly target?: string | null;
    readonly targetBefore?: number | null;
    readonly targetAfter?: number | null;
  };
}

interface Progress {
  readonly imageCount: number;
  readonly engineAvailable: boolean;
  readonly currentModel: ModelVersion | null;
  readonly runs: readonly Run[];
}

const FLOW = [
  { key: 'samples', title: '收集样本', text: '校对整页，保留原图和正确答案。' },
  { key: 'train', title: '训练候选', text: '用有点和无点裁片拟合低八度点检测器。' },
  { key: 'eval', title: '同批评测', text: '用同一批谱分别跑基线和候选。' },
  { key: 'compare', title: '比较结果', text: '查看目标错误、改坏的小节和耗时。' },
  { key: 'activate', title: '手动启用', text: '真实留出谱验证通过后，再切换模型。' },
] as const;

const SPLIT_LABELS = { train: '训练组', validation: '验证组', test: '留出测试组', regression: '开发回归组' };
const TASK_LABELS = { train: '训练低八度点模型', eval: '评测识谱', compare: '比较基线与候选' };
const STATE_LABELS = { running: '进行中', done: '已完成', failed: '失败', interrupted: '已中断' };
const PHASE_LABELS: Readonly<Record<string, string>> = {
  prepare: '准备输入', synthetic: '生成合成裁片', labels: '读取人工标注裁片', fit: '拟合模型权重',
  weights: '写入候选权重', recognize: '逐页识别并评分', report: '写入评测报告', compare: '对照同一快照的小节',
};
const TIME_FORMAT = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'medium' });

function modelLabel(model?: ModelVersion | null) {
  if (!model) return '默认基线';
  return [model.name ?? '候选模型', model.hash?.slice(0, 8)].filter(Boolean).join(' · ');
}

const RunRow: React.FC<{ run: Run }> = ({ run }) => {
  const running = run.status === 'running';
  const counted = run.done != null && run.total != null && run.total > 0;
  const phase = PHASE_LABELS[run.phase] ?? '处理任务';
  return (
    <li className="omr-run">
      <div className="omr-run-heading">
        <strong>{TASK_LABELS[run.task]}</strong>
        <span className={`omr-run-state is-${run.status}`}>{STATE_LABELS[run.status]}</span>
        <time dateTime={new Date(run.updatedAt).toISOString()}>{TIME_FORMAT.format(run.updatedAt)}</time>
      </div>
      <div className="omr-run-context">
        {[run.dataset, run.split && SPLIT_LABELS[run.split], run.task === 'eval' ? modelLabel(run.model) : run.output]
          .filter(Boolean).join(' · ')}
      </div>
      {running && <div className="omr-run-progress">
        <progress aria-label={phase} max={counted ? run.total ?? 1 : 1} value={counted ? run.done ?? 0 : undefined} />
        <span>{phase}{counted && ` · ${run.done}/${run.total} ${run.unit === 'pages' ? '页' : '张裁片'}`}</span>
      </div>}
      {run.examples && <p>合成裁片 {run.examples.synthetic} 张 · 人工标注裁片 {run.examples.confirmed} 张 · 权重 {run.model?.hash?.slice(0, 8)}</p>}
      {run.task === 'train' && !running && run.phases && run.phases.length > 1 &&
        <p className="omr-run-context">{run.phases.map(item => PHASE_LABELS[item] ?? item).join(' → ')}</p>}
      {run.metrics && <p>{run.metrics.pages} 页 · 正确小节 {run.metrics.correct}/{run.metrics.measures}</p>}
      {run.error && <p className="recognition-error">{run.error}</p>}
      {run.status === 'interrupted' && <p>进程已退出，未写入完成记录。</p>}
    </li>
  );
};

const Comparison: React.FC<{ run: Run; model: ModelVersion | null }> = ({ run, model }) => {
  const data = run.comparison;
  if (!data) return null;
  const enabled = Boolean(model?.hash && model.hash === run.model?.hash);
  const hasCandidate = Boolean(run.model?.hash);
  return (
    <section className="omr-progress-comparison" aria-label="最近一次对比">
      <div className="omr-section-heading">
        <h3>最近一次对比</h3>
        <span>{run.split && SPLIT_LABELS[run.split]} · {data.pages} 页 · 快照 {run.dataHash?.slice(0, 8)}</span>
      </div>
      <div className="omr-comparison-bars">
        {([['基线', data.baseline, data.baselineModel], ['待评估版本', data.candidate, run.model]] as const).map(([label, count, version]) => (
          <div className="omr-comparison-row" key={label}>
            <div><strong>{label}</strong><span>{modelLabel(version)}</span></div>
            <meter aria-label={`${label}正确小节`} min={0} max={Math.max(data.measures, 1)} value={count} />
            <b>{count}/{data.measures}</b>
          </div>
        ))}
      </div>
      <div className="omr-comparison-facts">
        <span>修对 <b>{data.fixed}</b></span>
        <span>改坏 <b>{data.regressed}</b></span>
        {data.target && <span>{data.target === 'octave' ? '八度/变音错误' : data.target} <b>{data.targetBefore} → {data.targetAfter}</b></span>}
        {data.baselineMs != null && data.candidateMs != null &&
          <span>每页耗时中位数 <b>{data.baselineMs} → {data.candidateMs} ms</b></span>}
      </div>
      <p>{!hasCandidate ? '这次对比没有低八度点模型。' : enabled ? '该候选权重与当前配置一致。' : '该候选权重尚未启用。'}
        {run.split === 'regression' && ' 本次为开发回归，真实新谱仍需单独验证。'}</p>
    </section>
  );
};

const COMMANDS = [
  'pnpm omr:train --out local-runs/dots-v1.json',
  'pnpm omr:eval --split validation --out local-runs/baseline-v1',
  'pnpm omr:eval --split validation --model local-runs/dots-v1.json --target octave --out local-runs/candidate-v1',
  'pnpm omr:compare --baseline local-runs/baseline-v1/report.json --candidate local-runs/candidate-v1/report.json --out local-runs/comparison-v1',
].join('\n');

export const TrainingProgress: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<Progress>();
  const [error, setError] = useState('');

  useEffect(() => {
    dialog.current?.showModal();
    const request = new AbortController();
    let timer: number | undefined;
    const refresh = async () => {
      try {
        const response = await fetch('/api/recognition-lab/training-progress', { signal: request.signal });
        if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('请从本机运行的实验页查看训练记录。');
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        if (!Array.isArray(result.runs)) throw new Error('本机训练记录格式有误。');
        if (!request.signal.aborted) {
          setData(result);
          setError('');
        }
      } catch (failure) {
        if (!request.signal.aborted) setError(failure instanceof Error ? failure.message : '无法读取本机训练记录。');
      } finally {
        if (!request.signal.aborted) timer = window.setTimeout(refresh, 1800);
      }
    };
    void refresh();
    return () => { request.abort(); window.clearTimeout(timer); };
  }, []);

  const active = data?.runs.filter(run => run.status === 'running') ?? [];
  const history = data?.runs.filter(run => run.status !== 'running').slice(0, 6) ?? [];
  const comparison = data?.runs.find(run => run.status === 'done' && run.comparison);
  return (
    <dialog ref={dialog} className="recognition-settings omr-training" aria-labelledby="omr-training-title" onClose={onClose}>
      <header className="omr-training-header">
        <div>
          <h2 id="omr-training-title">本地模型进度</h2>
          <p>{data && !data.engineAvailable ? '本地识谱引擎未安装' :
            data?.currentModel && !data.currentModel.hash ? `权重不可用 · ${data.currentModel.name}` :
              data ? `当前识谱配置 · ${modelLabel(data.currentModel)}` : '读取本机识谱配置…'}</p>
        </div>
        <button type="button" className="recognition-action" onClick={() => dialog.current?.close()}>关闭</button>
      </header>
      {error && <p className="recognition-error" role="status">{error}</p>}
      <ol className="omr-flow" aria-label="模型更新流程">
        {FLOW.map(step => (
          <li key={step.key} className={active.some(run => run.task === step.key) ? 'is-running' : ''}>
            <strong>{step.title}</strong>
            <p>{step.text}</p>
            {step.key === 'samples' && data && <span>本机样本库 {data.imageCount} 张原图</span>}
          </li>
        ))}
      </ol>
      <div className="omr-model-explainer">
        <span className="omr-music-example" aria-label="普通五变为低八度五">5 <span aria-hidden="true">→</span> <b>5</b></span>
        <p>当前候选只补查数字下方漏读的低八度点。整页校对稿用于评测，人工标注的点位裁片可加入训练。生成权重之后，还要启用才会参与识谱。</p>
      </div>
      {comparison && data && <Comparison run={comparison} model={data.currentModel} />}
      <section className="omr-training-runs" aria-label="本地训练与评测任务">
        <div className="omr-section-heading">
          <h3>训练与评测记录</h3>
          <span role="status">{active.length ? `${active.length} 个任务进行中` : data ? '当前无运行中的任务' : ''}</span>
        </div>
        {active.length + history.length > 0 ? <ul>{[...active, ...history].map(run => <RunRow key={run.id} run={run} />)}</ul> :
          data && <p className="recognition-hint">运行本地训练或评测命令后，进度会自动显示在这里。</p>}
      </section>
      <details className="omr-training-commands">
        <summary>本机运行命令</summary>
        <p>在仓库根目录运行。示例先用合成裁片训练，评测读取已划入验证组的整页样本。每轮使用新的输出路径。</p>
        <pre><code>{COMMANDS}</code></pre>
        <p>已有人工标注的点位裁片时，用 <code>omr:train --labels 路径</code> 把训练组的裁片加入训练。</p>
        <p>候选通过真实留出测试后，设置 <code>JIANPU_OMR_DOT_MODEL</code> 为权重的绝对路径并重启本地服务。移除该设置并重启即可恢复默认基线。</p>
      </details>
    </dialog>
  );
};
