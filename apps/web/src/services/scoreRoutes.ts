export type ScoreRoute =
  | { readonly kind: 'new' }
  | { readonly kind: 'local'; readonly id: string }
  | { readonly kind: 'library'; readonly categoryId: string; readonly scoreId: string }
  | { readonly kind: 'community'; readonly id: string }
  | { readonly kind: 'unknown' };

export const SCORE_ROUTE_PREFIX = '/score';

export function scoreNewPath(): string {
  return SCORE_ROUTE_PREFIX;
}

export function myScorePath(id: string): string {
  return `${SCORE_ROUTE_PREFIX}/${encodeURIComponent(id)}`;
}

export function libraryScorePath(categoryId: string, scoreId: string): string {
  return `${SCORE_ROUTE_PREFIX}/library/${encodeURIComponent(categoryId)}/${encodeURIComponent(scoreId)}`;
}

export function communityScorePath(id: string): string {
  return `${SCORE_ROUTE_PREFIX}/community/${encodeURIComponent(id)}`;
}

/** 兼容旧版 /edit 书签，将路径映射到新的 /score 路由；不是编辑路由时返回 null。 */
export function legacyEditPathToScore(pathname: string): string | null {
  if (pathname === '/edit') return SCORE_ROUTE_PREFIX;
  if (pathname.startsWith('/edit/')) return `${SCORE_ROUTE_PREFIX}${pathname.slice('/edit'.length)}`;
  return null;
}

function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

export function parseScoreRoute(pathname: string): ScoreRoute {
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] !== 'score') return { kind: 'unknown' };
  if (parts.length === 1) return { kind: 'new' };
  if (parts.length === 2) {
    const id = decodeSegment(parts[1]);
    return id ? { kind: 'local', id } : { kind: 'unknown' };
  }
  if (parts.length === 3 && parts[1] === 'community') {
    const id = decodeSegment(parts[2]);
    return id ? { kind: 'community', id } : { kind: 'unknown' };
  }
  if (parts.length === 4 && parts[1] === 'library') {
    const categoryId = decodeSegment(parts[2]);
    const scoreId = decodeSegment(parts[3]);
    return categoryId && scoreId ? { kind: 'library', categoryId, scoreId } : { kind: 'unknown' };
  }
  return { kind: 'unknown' };
}
