import { AccordionPanel } from '../ui/Accordion';
/**
 * 识别结果展示组件
 */

import { Play, Square } from 'lucide-react';
import { Button, Textarea } from '../ui/shadcn';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { parse } from '@hh-jianpu/core';
import { Player } from '../../adapters/audio/synth';
import { useStore } from '../../store/useStore';
import type { OCRResult } from '../../services/ocr';

interface RecognitionResultProps {
  result: OCRResult;
  source: string;
  preliminary: boolean;
  busy: boolean;
  candidate: string | null;
  mergedLyrics: boolean;
  onChange: (source: string) => void;
}

export const RecognitionResult: React.FC<RecognitionResultProps> = ({
  result,
  source,
  preliminary,
  busy,
  candidate,
  mergedLyrics,
  onChange,
}) => {
  const preview = useRef<Player | null>(null);
  const [playing, setPlaying] = useState(false);
  const [playbackError, setPlaybackError] = useState(false);
  const parsed = useMemo(() => parse(source), [source]);

  useEffect(() => () => {
    preview.current?.dispose();
    preview.current = null;
  }, []);
  useEffect(() => { preview.current?.stop(); }, [source]);

  const handlePlayPreview = async () => {
    if (preview.current && playing) {
      preview.current.stop();
      return;
    }
    if (!parsed.score || parsed.errors.length) return;
    setPlaybackError(false);
    useStore.getState().stop();
    const player = preview.current ?? new Player();
    preview.current = player;
    player.setStatusChangeCallback(status => setPlaying(status === 'playing'));
    player.loadScore(parsed.score);
    player.setTempo(parsed.score.metadata.tempo || 120);
    setPlaying(true);
    try {
      await player.play();
    } catch {
      if (preview.current === player) {
        setPlaying(false);
        setPlaybackError(true);
      }
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label htmlFor="ocr-reviewed-source" className="text-sm font-semibold text-ink">
            {preliminary ? '旋律草稿' : '识别结果'}
          </label>
          <p className="mt-0.5 text-xs tabular-nums text-secondary">
            {source.length} 字符 · {preliminary ? '草稿耗时' : '识别耗时'} {(result.duration / 1000).toFixed(1)} 秒
          </p>
        </div>
        <Button variant="unstyled" type="button" onClick={() => void handlePlayPreview()} disabled={!playing && (!parsed.score || parsed.errors.length > 0)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-divider px-3 py-2 text-xs font-medium text-link hover:bg-selection disabled:opacity-50">
          {playing ? <Square size={14} aria-hidden /> : <Play size={14} aria-hidden />}
          {playing ? '停止试听' : '试听旋律'}
        </Button>
      </div>
      <Textarea id="ocr-reviewed-source" value={source} spellCheck={false}
        onChange={event => onChange(event.currentTarget.value)}
        className="block h-[clamp(10rem,36dvh,22rem)] w-full resize-none rounded-lg border border-divider bg-canvas px-4 py-3 font-mono text-sm leading-6 text-ink" />
      {playbackError && <p role="alert" className="text-sm text-error">试听失败，请重试。</p>}
      <p className="text-xs leading-5 text-secondary">
        {parsed.errors.length > 0 ? '部分简谱暂时无法解析，请检查后再试听。'
          : preliminary && busy ? '可以先校对旋律。现在应用草稿将停止后续识别。' : '请核对音符、节拍和歌词，可直接在上方修改。'}
      </p>
      {candidate !== null && candidate !== source && (
        <AccordionPanel className="rounded-md border border-divider p-3" title={mergedLyrics ? '预览歌词合并' : '查看完整识别结果'}>
          <Textarea value={candidate} readOnly aria-label="完整识别预览"
            className="mt-2 h-32 w-full rounded-md bg-canvas font-mono text-sm" />
          <Button variant="unstyled" type="button" className="text-sm text-link underline" onClick={() => onChange(candidate)}>
            {mergedLyrics ? '将歌词合并到草稿' : '采用完整结果'}
          </Button>
        </AccordionPanel>
      )}

      {/* 警告信息 */}
      {result.warnings.length > 0 && (
        <div className="bg-warning-soft border border-divider rounded-md p-3">
          <p className="text-sm font-medium text-warning mb-1">请核对以下内容</p>
          <ul className="text-sm text-warning space-y-1">
            {result.warnings.map((warning, index) => (
              <li key={index}>• {warning}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
