/**
 * 识别结果展示组件
 */

import { Button, Textarea } from '../ui/shadcn';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { parse } from '@hh-jianpu/core';
import { Player } from '../../adapters/audio/synth';
import { useStore } from '../../store/useStore';
import type { OCRResult, ImportMode } from '../../services/ocr';

interface RecognitionResultProps {
  result: OCRResult;
  source: string;
  preliminary: boolean;
  busy: boolean;
  candidate: string | null;
  mergedLyrics: boolean;
  onChange: (source: string) => void;
  onApply: (mode: ImportMode) => void;
  onCancel: () => void;
}

export const RecognitionResult: React.FC<RecognitionResultProps> = ({
  result,
  source,
  preliminary,
  busy,
  candidate,
  mergedLyrics,
  onChange,
  onApply,
  onCancel,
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
    <div className="space-y-4">
      {/* 成功标题 */}
      <div className="flex items-center gap-2 text-success">
        <span className="text-2xl">✅</span>
        <h3 className="text-lg font-semibold">{preliminary ? '旋律草稿' : '识别完成'}</h3>
      </div>

      {/* 识别结果预览 */}
      <div>
        <label htmlFor="ocr-reviewed-source" className="block text-sm font-medium text-ink mb-2">识别结果</label>
        <Textarea
          id="ocr-reviewed-source"
          value={source}
          onChange={event => onChange(event.currentTarget.value)}
          className="w-full h-64 px-3 py-2 border border-barline rounded-md bg-canvas text-ink font-mono text-sm resize-none focus:outline-none"
        />
        <Button variant="unstyled" type="button" onClick={() => void handlePlayPreview()} disabled={!playing && (!parsed.score || parsed.errors.length > 0)}
          className="text-sm text-link underline disabled:opacity-50">
          {playing ? '停止试听' : '试听旋律'}
        </Button>
        {playbackError && <p role="alert" className="text-sm text-error">试听失败，请重试。</p>}
      </div>

      {candidate !== null && candidate !== source && (
        <details className="rounded-md border border-divider p-3">
          <summary>{mergedLyrics ? '预览歌词合并' : '查看完整识别结果'}</summary>
          <Textarea value={candidate} readOnly aria-label="完整识别预览"
            className="mt-2 h-32 w-full rounded-md bg-canvas font-mono text-sm" />
          <Button variant="unstyled" type="button" className="text-sm text-link underline" onClick={() => onChange(candidate)}>
            {mergedLyrics ? '将歌词合并到草稿' : '采用完整结果'}
          </Button>
        </details>
      )}

      {/* 统计信息 */}
      <div className="text-sm text-played">
        <p>
          识别耗时: <span className="font-medium">{(result.duration / 1000).toFixed(1)}秒</span>
        </p>
        <p>
          内容长度: <span className="font-medium">{source.length}字符</span>
        </p>
      </div>

      {/* 警告信息 */}
      {result.warnings.length > 0 && (
        <div className="bg-warning-soft border border-divider rounded-md p-3">
          <p className="text-sm font-medium text-warning mb-1">⚠️ 注意事项：</p>
          <ul className="text-sm text-warning space-y-1">
            {result.warnings.map((warning, index) => (
              <li key={index}>• {warning}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 提示 */}
      <div className="bg-selection border border-divider rounded-md p-3">
        <p className="text-sm text-link">
          💡 请在编辑器中检查并修正识别结果。识别准确率受图片质量影响。
        </p>
      </div>

      {/* 操作按钮 */}
      <div className="flex justify-end gap-3 pt-2">
        <Button variant="unstyled" size={null}
          onClick={onCancel}
          className="px-4 py-2 border border-barline text-ink rounded-md hover:bg-canvas transition-colors"
        >
          取消
        </Button>
        <Button variant="unstyled" size={null}
          onClick={() => onApply('append')}
          className="px-4 py-2 border border-highlight text-highlight rounded-md hover:bg-selection transition-colors"
        >
          {preliminary && busy ? '仅追加旋律草稿' : '追加到末尾'}
        </Button>
        <Button variant="default" size={null}
          onClick={() => onApply('replace')}
          className="px-4 py-2 primary-action rounded-md"
        >
          {preliminary && busy ? '仅应用旋律草稿' : '替换内容'}
        </Button>
      </div>
    </div>
  );
};
