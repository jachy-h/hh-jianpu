import { useCallback, useEffect, useRef, useState } from 'react';
import { loadDiySounds, saveDiySound } from './diySoundStorage';
import type { DiySaveResult, DiySoundData, DiySoundKind } from './diySoundStorage';

const EMPTY: DiySoundData = {
  accent: null,
  weak: null,
  accentId: null,
  weakId: null,
  status: 'loading',
};

/** DIY 重拍 / 弱拍采样的云存储读写。 */
export function useDiySounds(): DiySoundData & {
  readonly save: (kind: DiySoundKind, wav: string) => Promise<DiySaveResult>;
} {
  const [state, setState] = useState<DiySoundData>(EMPTY);
  const stateRef = useRef(state);
  stateRef.current = state;
  const touchedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void loadDiySounds().then((next) => {
      // 用户在加载完成前已经开始录音时，不让云端旧数据覆盖本次录音。
      if (cancelled || touchedRef.current) return;
      setState(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const save = useCallback(async (kind: DiySoundKind, wav: string): Promise<DiySaveResult> => {
    touchedRef.current = true;
    // 先让本次页面立即使用新录音；云存储失败时仍然可以在当前会话内播放。
    setState((current) => (
      kind === 'accent'
        ? { ...current, accent: wav }
        : { ...current, weak: wav }
    ));
    const existingId = stateRef.current[kind === 'accent' ? 'accentId' : 'weakId'];
    const result = await saveDiySound(kind, wav, existingId);
    setState((current) => {
      if (result.ok) {
        return kind === 'accent'
          ? { ...current, accent: wav, accentId: result.id, status: 'saved' }
          : { ...current, weak: wav, weakId: result.id, status: 'saved' };
      }
      return { ...current, status: result.status };
    });
    return result;
  }, []);

  return { ...state, save };
}
