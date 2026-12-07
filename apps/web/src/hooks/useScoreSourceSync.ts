import { useCallback, useMemo, useRef, useState } from 'react';
import { getScoreVoices, type Score } from '@hh-jianpu/core';

export interface SourceRange { from: number; to: number }

/** 两侧共享选区；滚动定位只改变视口，不改变编辑器选区。 */
export function useScoreSourceSync(score: Score | null, source: string) {
  // 防抖解析期间旧谱面的 offset 不能用于新源码。
  const snapshot = useRef({ score, source });
  if (snapshot.current.score !== score) snapshot.current = { score, source };
  const mapped = snapshot.current.source === source;
  const [selection, setSelection] = useState<{ source: string; range: SourceRange } | null>(null);
  const [location, setLocation] = useState<SourceRange | null>(null);
  const [clearSelectionToken, setClearSelectionToken] = useState(0);
  const [scrollToMeasure, setScrollToMeasure] = useState<number>();
  const [scrollToLine, setScrollToLine] = useState<{ line: number } | null>(null);
  const measures = useMemo(() => score && mapped ? getScoreVoices(score).flatMap(voice => voice.measures)
    .sort((a, b) => (a.sourceLine ?? 0) - (b.sourceLine ?? 0) || a.number - b.number) : [], [score, mapped]);
  const selectedSourceRange = mapped && selection?.source === source ? selection.range : null;

  const handleSelectionChange = useCallback((range: SourceRange | null) => {
    // 光标（没有实际选中文本）不保留预览高亮，避免点击空白后音符仍亮着。
    if (!range || range.from === range.to) {
      setSelection(null);
      return;
    }
    setSelection({ source, range });
    const measure = measures.find(item => item.sourceRange &&
      range.from < item.sourceRange.to && range.to > item.sourceRange.from);
    if (measure) setScrollToMeasure(measure.number);
  }, [source, measures]);

  const handleSourceRangeSelect = useCallback((range: SourceRange) => {
    if (!mapped) return;
    setLocation({ ...range });
    setSelection({ source, range });
  }, [source, mapped]);

  const clearSourceRange = useCallback(() => {
    setSelection(null);
    setLocation(null);
    setClearSelectionToken(token => token + 1);
  }, []);

  const handleEditorScroll = useCallback((line: number) => {
    // 同一源码行可能包含多个小节，始终使用该行的第一个小节。
    const preceding = measures.filter(item => (item.sourceLine ?? 1) <= line);
    const sourceLine = preceding[preceding.length - 1]?.sourceLine;
    const target = preceding.find(item => item.sourceLine === sourceLine) ?? measures[0];
    if (target) setScrollToMeasure(target.number);
  }, [measures]);

  const handlePreviewScroll = useCallback((number: number, voiceId?: 'upper' | 'lower') => {
    if (!mapped) return;
    const voice = voiceId === 'lower' ? score?.secondaryVoice?.measures : score?.measures;
    const measure = voice?.find(item => item.number === number);
    if (measure?.sourceLine) setScrollToLine({ line: measure.sourceLine });
  }, [score, mapped]);

  return { selectedSourceRange, sourceRangeToLocate: location, clearSelectionToken, scrollToMeasure, scrollToLine,
    handleSelectionChange, handleSourceRangeSelect, clearSourceRange, handleEditorScroll, handlePreviewScroll };
}
