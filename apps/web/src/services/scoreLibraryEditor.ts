/**
 * 本机开发环境的公共曲谱保存客户端。
 *
 * 接口仅在 Vite dev server（`pnpm dev`）中存在；生产构建不会渲染入口按钮。
 */

export interface LibraryCategorySummary {
  readonly id: string;
  readonly name: string;
  readonly order: number;
  readonly enabled: boolean;
}

export interface SaveScoreToLibraryInput {
  readonly categoryId?: string;
  readonly newCategory?: {
    readonly name: string;
    readonly id?: string;
    readonly order?: number;
  };
  readonly name: string;
  readonly source: string;
}

export interface SaveScoreToLibraryResult {
  /** 例如 resources/scores/examples/送别-20261207-090503.jsonc */
  readonly path: string;
  readonly category: { readonly id: string; readonly name: string };
  /** 开发服务器是否已完成资源重建，可安全刷新页面 */
  readonly ready: boolean;
}

const BASE_URL = '/api/score-library';

/** 探测本机保存接口并返回分类；接口不可用时返回 null。 */
export async function probeScoreLibraryEditor(): Promise<readonly LibraryCategorySummary[] | null> {
  try {
    const response = await fetch(`${BASE_URL}/categories`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (!data || typeof data !== 'object') return null;
    const categories = (data as { categories?: unknown }).categories;
    if (!Array.isArray(categories)) return null;
    return categories.filter((item): item is LibraryCategorySummary => {
      if (!item || typeof item !== 'object') return false;
      const value = item as Record<string, unknown>;
      return typeof value.id === 'string'
        && typeof value.name === 'string'
        && typeof value.order === 'number'
        && typeof value.enabled === 'boolean';
    });
  } catch {
    return null;
  }
}

/** 把一首曲谱复制到公共曲谱资源目录。 */
export async function saveScoreToLibrary(input: SaveScoreToLibraryInput): Promise<SaveScoreToLibraryResult> {
  const response = await fetch(`${BASE_URL}/save`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(input),
  });
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const message = data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string'
      ? (data as { error: string }).error
      : '保存到公共曲谱库失败，请重试。';
    throw new Error(message);
  }
  if (!data || typeof data !== 'object') throw new Error('保存接口返回格式有误。');
  const value = data as Record<string, unknown>;
  const category = value.category as { id?: unknown; name?: unknown } | undefined;
  if (typeof value.path !== 'string' || !category || typeof category.id !== 'string' || typeof category.name !== 'string') {
    throw new Error('保存接口返回格式有误。');
  }
  return {
    path: value.path,
    category: { id: category.id, name: category.name },
    ready: value.ready === true,
  };
}
