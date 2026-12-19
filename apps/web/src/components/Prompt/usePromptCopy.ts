import { useCallback, useEffect, useRef, useState } from 'react';

/** AI 识谱 Prompt 的静态资源地址，随 Vite base 部署。 */
const PROMPT_URL = `${import.meta.env.BASE_URL}prompts/hh-jianpu-transcribe.md`;
const COPY_RESET_MS = 3000;

export type PromptCopyState = 'idle' | 'loading' | 'copied' | 'error';

let promptCache: string | null = null;
let promptRequest: Promise<string> | null = null;

/** 读取 Prompt 文本；多个按钮共用内存缓存与同一个请求。 */
async function loadPrompt(): Promise<string> {
  if (promptCache) return promptCache;
  if (!promptRequest) {
    promptRequest = fetch(PROMPT_URL)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.text();
      })
      .then((text) => {
        promptCache = text;
        return text;
      })
      .finally(() => {
        promptRequest = null;
      });
  }
  return promptRequest;
}

/** 复制 AI 识谱 Prompt，并在复制后短暂展示状态。 */
export function usePromptCopy() {
  const [copyState, setCopyState] = useState<PromptCopyState>('idle');
  const resetTimerRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => () => clearTimeout(resetTimerRef.current), []);

  const copy = useCallback(async () => {
    if (copyState === 'loading') return;
    clearTimeout(resetTimerRef.current);
    setCopyState('loading');
    try {
      await navigator.clipboard.writeText(await loadPrompt());
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }
    resetTimerRef.current = setTimeout(() => setCopyState('idle'), COPY_RESET_MS);
  }, [copyState]);

  return { copyState, copy };
}
