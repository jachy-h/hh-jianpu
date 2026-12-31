import { LAB_EXPERIMENTS } from './gallery';

export const SEEN_EXPERIMENTS_KEY = 'hh-jianpu:seen-lab-experiments';

function browserHasHistory(storage: Storage) {
  for (let index = 0; index < storage.length; index++) {
    if (/^hh-jianpu[:-]/.test(storage.key(index) ?? '')) return true;
  }
  return false;
}

export function readSeenExperiments(): string[] {
  try {
    const storage = window.localStorage;
    const saved: unknown = JSON.parse(storage.getItem(SEEN_EXPERIMENTS_KEY) ?? 'null');
    if (Array.isArray(saved) && saved.every(path => typeof path === 'string')) return saved;
    // 新访客以当前画廊为起点，升级前已有浏览器记录的用户可看到本次新增项。
    const returning = browserHasHistory(storage);
    const seen = LAB_EXPERIMENTS.filter(experiment => !returning || !experiment.newForReturningVisitors)
      .map(experiment => experiment.path);
    storage.setItem(SEEN_EXPERIMENTS_KEY, JSON.stringify(seen));
    return seen;
  } catch {
    return LAB_EXPERIMENTS.map(experiment => experiment.path);
  }
}

export function markExperimentSeen(path: string): string[] {
  const seen = readSeenExperiments();
  if (seen.includes(path)) return seen;
  const next = [...seen, path];
  try {
    window.localStorage.setItem(SEEN_EXPERIMENTS_KEY, JSON.stringify(next));
  } catch {
    // 存储不可用时，当前页面仍可更新徽标。
  }
  return next;
}

/** 覆盖书签、浏览器菜单新开标签页等没有卡片点击事件的入口。 */
export function recordExperimentEntry(pathname: string) {
  const path = pathname.replace(/\/+$/, '');
  const experiment = LAB_EXPERIMENTS.find(item => item.path.replace(/\/+$/, '') === path);
  if (experiment) markExperimentSeen(experiment.path);
  else readSeenExperiments();
}
