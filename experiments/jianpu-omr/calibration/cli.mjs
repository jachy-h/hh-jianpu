import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { basename, dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { DEFAULT_DATASET, importSample, inputImage, sha256, snapshot } from './dataset.mjs';
import { trackRun } from './progress.mjs';

const python = process.env.JIANPU_OMR_PYTHON ?? fileURLToPath(new URL('../.venv/bin/python', import.meta.url));
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    ...Object.fromEntries(['dataset', 'split', 'out', 'baseline', 'candidate', 'labels', 'seed', 'hypothesis', 'target', 'model']
      .map(key => [key, { type: 'string' }])),
    'crops': { type: 'boolean' },
  },
});
const [command, ...files] = positionals;
const dataset = values.dataset ?? DEFAULT_DATASET;
const update = ['train', 'eval', 'compare'].includes(command)
  ? trackRun({ task: command, dataset: command === 'compare' ? undefined : dataset,
    split: values.split, output: values.out })
  : async () => {};

function reportModel(report) {
  if (report.model !== undefined) return report.model;
  const hashes = [...new Set(report.cases.flatMap(item => item.engine?.model ? [item.engine.model] : []))];
  return hashes.length === 1 ? { hash: hashes[0], name: null } : null;
}

const counts = cases => cases.reduce((total, item) => {
  for (const [key, value] of Object.entries(item.totals)) total[key] = (total[key] ?? 0) + value;
  total.pages.add(item.imageHash);
  return total;
}, { pages: new Set() });

function summary(cases) {
  const totals = counts(cases);
  const times = [...new Map(cases.map(item => [item.inputHash, item.elapsedMs])).values()].sort((a, b) => a - b);
  const minutes = cases.flatMap(item => item.minutes === undefined ? [] : [item.minutes]).sort((a, b) => a - b);
  const median = list => list.length ? (list[Math.floor((list.length - 1) / 2)] + list[Math.floor(list.length / 2)]) / 2 : null;
  const categories = {};
  for (const item of cases) {
    for (const { category } of item.errors) categories[category] = (categories[category] ?? 0) + 1;
  }
  return {
    ...totals, pages: totals.pages.size, categories,
    diagnosticCount: cases.reduce((total, item) => total + item.diagnostics.length, 0),
    medianMs: median(times), medianReviewMinutes: median(minutes), timedPages: minutes.length,
  };
}

const markdown = text => String(text ?? '').replaceAll('|', '\\|').replace(/[\r\n]+/g, ' ');

async function save(out, name, result, lines) {
  await mkdir(out, { recursive: true });
  await Promise.all([
    writeFile(join(out, name + '.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' }),
    writeFile(join(out, name + '.md'), lines.join('\n') + '\n', { flag: 'wx' }),
  ]);
  console.log(join(resolve(out), name + '.md'));
}

async function exportCrops(sample, score, result) {
  const folder = join('examples', sample.inputHash);
  const dir = join(values.out, folder);
  await mkdir(dir, { recursive: true });
  const regions = new Map();
  for (const error of score.errors) {
    if (!error.region || error.category === 'unsupported') continue;
    const key = JSON.stringify([error.region.top, error.region.bottom]);
    if (!regions.has(key)) regions.set(key, { ...error.region, file: `row-${sha256(key).slice(0, 16)}.png` });
    error.crop = join(folder, regions.get(key).file);
  }
  const { image } = inputImage(sample);
  await writeFile(join(dir, 'input.png'), image);
  if (result?.noteBoxes) await writeFile(join(dir, 'boxes.json'), JSON.stringify(result.noteBoxes, null, 2));
  if (!regions.size) return;
  const process = spawnSync(python, [fileURLToPath(new URL('./crops.py', import.meta.url)), dir], {
    input: JSON.stringify([...regions.values()]), encoding: 'utf8',
  });
  if (process.error || process.status !== 0) throw new Error(process.error?.message ?? process.stderr);
}

async function evaluate() {
  if (!['train', 'validation', 'test', 'regression'].includes(values.split) || !values.out) {
    throw new Error('eval requires --split train|validation|test|regression and --out');
  }
  if (values.model) process.env.JIANPU_OMR_DOT_MODEL = resolve(values.model);
  const modelFile = process.env.JIANPU_OMR_DOT_MODEL;
  const model = modelFile ? { name: basename(modelFile), hash: sha256(await readFile(modelFile)) } : null;
  await update({ model, phase: 'prepare' });
  const [{ recognize, getLocalStatus }, { evaluateScore }] = await Promise.all([
    import('../eval/recognize.mjs'), import('./score.mjs'),
  ]);
  const { local } = await getLocalStatus();
  if (!local) throw new Error('Install the local OMR engine using the experiment README.');

  const entries = (await snapshot(dataset)).filter(item => item.split === values.split);
  const pending = entries.filter(({ sample }) => sample.reference.scope === 'draft')
    .map(({ sample }) => ({ file: sample.image.name, song: sample.song, origin: sample.origin }));
  const active = entries.filter(({ sample }) => sample.reference.scope !== 'draft');
  if (active.length === 0) throw new Error(`No reviewed OMR samples in the "${values.split}" split`);
  const dataHash = sha256(JSON.stringify(active.map(({ revision }) => revision).sort()));
  const cases = [];
  const recognized = new Map();
  const total = new Set(active.map(({ sample }) => sample.inputHash)).size;
  await update({ phase: 'recognize', done: 0, total, unit: 'pages', dataHash });
  for (const { sample, revision } of active) {
    const first = !recognized.has(sample.inputHash);
    if (first) {
      const { image, height } = inputImage(sample);
      const start = performance.now();
      let result = null;
      let failure = null;
      try {
        result = await recognize(image, height, { includeBoxes: values.crops });
      } catch (error) {
        failure = error.message;
      }
      if (result && (result.engine?.model ?? null) !== (model?.hash ?? null)) {
        throw new Error('The model changed during evaluation. Use fixed weights and rerun.');
      }
      recognized.set(sample.inputHash, { result, failure, elapsedMs: Math.round(performance.now() - start) });
    }
    const { result, failure, elapsedMs } = recognized.get(sample.inputHash);
    const scored = evaluateScore(sample, result, failure);
    if (values.crops) await exportCrops(sample, scored, result);
    cases.push({
      revision, file: sample.image.name, imageHash: sample.hash, inputHash: sample.inputHash,
      song: sample.song, origin: sample.origin, kind: sample.kind,
      elapsedMs, minutes: sample.reference.minutes, engine: result?.engine ?? null,
      ...scored,
    });
    if (first) await update({ done: recognized.size });
  }
  const byOrigin = Object.fromEntries([...new Set(cases.map(item => item.origin))].sort()
    .map(origin => [origin, summary(cases.filter(item => item.origin === origin))]));
  const overall = summary(cases);
  const report = {
    version: 1, split: values.split, dataHash, model, summary: overall, byOrigin, pending,
    hypothesis: values.hypothesis ?? null, target: values.target ?? null, command: ['pnpm', 'omr:eval', ...process.argv.slice(3)],
    cases,
  };
  const lines = [
    '# 本地简谱识别评测', '',
    `数据组 \`${report.split}\` · 快照 \`${dataHash}\``, '',
    `已核对 ${overall.pages} 页 · 旋律小节 **${overall.correct ?? 0}/${overall.measures ?? 0}** · 待校对 ${pending.length} 页`,
    `歌词 **${overall.correctLyrics ?? 0}/${overall.lyrics ?? 0}** · 忽略标点 ${overall.correctLyricsWithoutPunctuation ?? 0}/${overall.lyrics ?? 0}`,
    `识别中位数 ${overall.medianMs ?? '—'} ms · 校对中位数 ${overall.medianReviewMinutes ?? '—'} 分钟（${overall.timedPages} 页）· 语法诊断 ${overall.diagnosticCount}`,
    '', '## 按来源', '',
    '| 来源 | 页 | 正确小节 | 漏行 | 多行 | 多识小节 | 排除小节 |', '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...Object.entries(byOrigin).map(([origin, item]) =>
      `| ${markdown(origin)} | ${item.pages} | ${item.correct}/${item.measures} | ${item.missingRows} | ${item.extraRows} | ${item.extraMeasures} | ${item.excluded} |`),
    '', '## 错误分布', '',
    ...Object.entries(overall.categories).sort((a, b) => b[1] - a[1]).map(([category, n]) => `- ${category} · ${n}`),
    '', '## 逐例差异', '',
    '| 文件 | 位置 | 类别 | 期望 | 实际 |', '| --- | --- | --- | --- | --- |',
    ...cases.flatMap(item => item.errors.map(error => {
      const { line, measure, region } = error;
      const position = [line && `行 ${line}`, measure && `小节 ${measure}`,
        region && `图高 ${(region.top * 100).toFixed(1)}–${(region.bottom * 100).toFixed(1)}%`].filter(Boolean).join(' · ');
      return `| ${markdown(item.file)} | ${position || '整页'}${error.crop ? ` · [裁图](${error.crop})` : ''} | ${error.category} | ${markdown(JSON.stringify(error.expected))} | ${markdown(JSON.stringify(error.actual))} |`;
    })),
    '', '## 待校对', '', ...pending.map(item => `- ${markdown(item.file)} · ${markdown(item.song)}`),
  ];
  await update({ phase: 'report', done: null, total: null, unit: null });
  await save(values.out, 'report', report, lines);
  await update({ status: 'done', metrics: {
    pages: overall.pages, correct: overall.correct ?? 0, measures: overall.measures ?? 0, medianMs: overall.medianMs,
  } });
}

async function compare() {
  const [base, candidate] = await Promise.all([values.baseline, values.candidate].map(async file => JSON.parse(await readFile(file, 'utf8'))));
  if (base.version !== candidate.version || base.split !== candidate.split || base.dataHash !== candidate.dataHash ||
      !base.cases.length || !candidate.cases.length) throw new Error('Compare requires nonempty reports from the same data snapshot and split');
  const model = reportModel(candidate);
  await update({ phase: 'compare', split: base.split, dataHash: base.dataHash, model });
  const prior = new Map(base.cases.map(item => [item.revision, item.measureResults]));
  const changes = { fixed: [], regressed: [] };
  for (const item of candidate.cases) {
    for (const [measure, after] of Object.entries(item.measureResults)) {
      const before = prior.get(item.revision)?.[measure];
      if (typeof before !== 'boolean' || before === after) continue;
      changes[after ? 'fixed' : 'regressed'].push({ file: item.file, origin: item.origin, revision: item.revision, measure: Number(measure) });
    }
  }
  const lines = [
    '# 本地识别候选对比', '',
    `数据组 ${base.split} · ${base.dataHash}`, '',
    `正确小节 ${base.summary.correct}/${base.summary.measures} → ${candidate.summary.correct}/${candidate.summary.measures}`,
    `识别中位数 ${base.summary.medianMs} → ${candidate.summary.medianMs} ms`,
    `多识小节 ${base.summary.extraMeasures} → ${candidate.summary.extraMeasures}`,
    ...(candidate.target ? [`目标错误 ${markdown(candidate.target)} · ${base.summary.categories[candidate.target] ?? 0} → ${candidate.summary.categories[candidate.target] ?? 0}`] : []),
    '', '## 各来源', '',
    ...Object.entries(candidate.byOrigin).map(([origin, item]) => {
      const before = base.byOrigin[origin];
      return `- ${markdown(origin)} · ${before.correct}/${before.measures} → ${item.correct}/${item.measures}`;
    }),
    ...Object.entries(changes).flatMap(([key, items]) => [
      '', `## ${key === 'fixed' ? '修对' : '改坏'}的小节 · ${items.length}`, '',
      ...items.map(item => `- ${markdown(item.file)} · 小节 ${item.measure}`),
    ]),
  ];
  await save(values.out, 'comparison', { split: base.split, dataHash: base.dataHash, baseline: base.summary, candidate: candidate.summary, ...changes }, lines);
  await update({
    status: 'done',
    comparison: {
      pages: base.summary.pages, baseline: base.summary.correct ?? 0,
      baselineModel: reportModel(base),
      candidate: candidate.summary.correct ?? 0, measures: base.summary.measures ?? 0,
      fixed: changes.fixed.length, regressed: changes.regressed.length,
      baselineMs: base.summary.medianMs, candidateMs: candidate.summary.medianMs,
      target: candidate.target,
      targetBefore: candidate.target ? base.summary.categories[candidate.target] ?? 0 : null,
      targetAfter: candidate.target ? candidate.summary.categories[candidate.target] ?? 0 : null,
    },
  });
}

async function train() {
  const seed = Number(values.seed ?? 42);
  if (!Number.isSafeInteger(seed) || seed < 0) throw new Error('--seed requires a nonnegative integer');
  if (values.labels) {
    const labels = JSON.parse(await readFile(values.labels, 'utf8'));
    if (!Array.isArray(labels) || !labels.length) throw new Error('Expected a nonempty array of confirmed dot labels');
    const approved = new Set((await snapshot(dataset))
      .filter(({ sample, split }) => split === 'train' && sample.reference.scope !== 'draft')
      .map(({ sample }) => sample.inputHash));
    for (const { image } of labels) {
      const bytes = await readFile(resolve(dirname(values.labels), image));
      if (!approved.has(sha256(bytes))) throw new Error('Dot labels must point to the recognition PNG of a confirmed training sample');
    }
  }
  const child = spawn(python, [fileURLToPath(new URL('./dots.py', import.meta.url)), resolve(values.out),
    String(seed), ...(values.labels ? [resolve(values.labels)] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
  const exit = new Promise(resolveExit => {
    child.once('error', resolveExit);
    child.once('close', resolveExit);
  });
  const lines = createInterface({ input: child.stdout });
  for await (const line of lines) {
    const { phase, done, total, unit } = JSON.parse(line);
    await update({ phase, done, total, unit });
  }
  const result = await exit;
  if (result instanceof Error) throw result;
  if (result !== 0) throw new Error('Model training failed');
  const weights = await readFile(values.out);
  const model = { name: basename(values.out), hash: sha256(weights) };
  const { real, synthetic_per_class: syntheticPerClass } = JSON.parse(weights);
  await update({ status: 'done', model, examples: { synthetic: syntheticPerClass * 2, confirmed: real[0] + real[1], seed } });
  console.log(`sha256 ${model.hash} ${resolve(values.out)}`);
}

try {
  if (command === 'import' && files.length) {
    for (const file of files) console.log(`${await importSample(dataset, file)} ${file}`);
  } else if (command === 'eval') {
    await update({});
    await evaluate();
  } else if (command === 'compare' && values.out && values.baseline && values.candidate) {
    await update({});
    await compare();
  } else if (command === 'train' && values.out) {
    await update({});
    await train();
  } else {
    throw new Error('See experiments/jianpu-omr/README.md for omr:import, omr:eval, omr:compare, and omr:train.');
  }
} catch (error) {
  await update({ status: 'failed', error: String(error.message).slice(0, 500) }).catch(() => {});
  console.error(error.message);
  process.exitCode = 1;
}
