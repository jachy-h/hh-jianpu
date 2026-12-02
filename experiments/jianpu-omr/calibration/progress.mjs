import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROGRESS_DIR = process.env.JIANPU_OMR_PROGRESS ||
  fileURLToPath(new URL('../../../local-runs/omr-progress/', import.meta.url));

async function list(directory) {
  try {
    return await readdir(directory);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

// 每个进程单独记录任务。原子替换保证轮询永远读到完整状态。
export function trackRun({ task, dataset, split, output }) {
  const startedAt = Date.now();
  const id = `${startedAt}-${randomUUID()}`;
  const path = join(PROGRESS_DIR, `${id}.json`);
  let state = {
    id, task, dataset: dataset && basename(dataset), split, output: output && basename(output),
    status: 'running', phase: 'prepare', phases: ['prepare'], pid: process.pid, startedAt,
  };
  return async patch => {
    if (patch.phase && state.phase !== patch.phase) state.phases = [...state.phases, patch.phase];
    state = { ...state, ...patch, updatedAt: Date.now() };
    await mkdir(PROGRESS_DIR, { recursive: true });
    const temp = path + '.tmp';
    await writeFile(temp, JSON.stringify(state));
    await rename(temp, path);
  };
}

function stillRunning(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== 'ESRCH';
  }
}

export async function readProgress(dataset) {
  const [files, images] = await Promise.all([list(PROGRESS_DIR), list(join(dataset, 'samples'))]);
  const [runs, counts] = await Promise.all([
    Promise.all(files.filter(file => /^\d+-[a-f0-9-]+\.json$/.test(file)).sort().reverse().slice(0, 24)
      .map(async file => {
        const { pid, ...data } = JSON.parse(await readFile(join(PROGRESS_DIR, file), 'utf8'));
        return data.status === 'running' && !stillRunning(pid) ? { ...data, status: 'interrupted' } : data;
      })),
    Promise.all(images.filter(dir => /^[a-f0-9]{64}$/.test(dir))
      .map(async dir => (await list(join(dataset, 'samples', dir))).some(file => /^[a-f0-9]{64}\.json$/.test(file)))),
  ]);
  return { runs, imageCount: counts.filter(Boolean).length };
}
