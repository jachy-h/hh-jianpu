import { useCallback, useEffect, useState } from 'react';
import { communityConfigured, searchCommunityTags } from '../services/communityScores';

export interface CommunityTagSearch {
  readonly matches: readonly string[];
  readonly searching: boolean;
  readonly enabled: boolean;
  readonly handleDraftChange: (value: string) => void;
  readonly reset: () => void;
}

/** 输入标签时防抖搜索社区已有标签；关闭或清空后丢弃候选与过期请求。 */
export function useCommunityTagSearch(active = true): CommunityTagSearch {
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const enabled = active && communityConfigured;

  const reset = useCallback(() => {
    setQuery('');
    setMatches([]);
    setSearching(false);
  }, []);

  const handleDraftChange = useCallback((value: string) => {
    setQuery(value);
    setMatches([]);
    setSearching(Boolean(value.trim()) && enabled);
  }, [enabled]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!enabled || !trimmed) {
      setSearching(false);
      setMatches([]);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    setMatches([]);
    const timer = window.setTimeout(() => {
      void searchCommunityTags(trimmed, 6, controller.signal)
        .then(result => {
          if (!controller.signal.aborted) setMatches(result);
        })
        .catch(() => {
          if (!controller.signal.aborted) setMatches([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 160);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, query]);

  return { matches, searching, enabled, handleDraftChange, reset };
}
