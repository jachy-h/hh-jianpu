import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge } from '../../components/ui/shadcn';
import { LAYERED_COPY, LAYERED_LAB_DEFAULTS, LAYERED_LAYOUT_CONFIG } from './config';
import { LayeredDesignNotes } from './LayeredDesignNotes';
import { LayeredGlobalScore } from './LayeredGlobalScore';
import { LayeredToolbar } from './LayeredToolbar';
import { LayeredZoomStrip } from './LayeredZoomStrip';
import {
  formatCompactBeats,
  formatKValue,
  measureEndBeat,
  viewModeHint,
} from './model';
import { LAYERED_SAMPLE_SCORE } from './sample';
import type { LayeredViewMode } from './types';
import { useCoarseBeatPosition } from './useCoarseBeat';
import { useLayeredPlayback } from './useLayeredPlayback';
import './layered-lab.css';

export const LayeredLayoutLab: React.FC = () => {
  const score = LAYERED_SAMPLE_SCORE;
  const playback = useLayeredPlayback(score);
  const { seek: seekBeat, stop: stopPlayback, playPause, finish, ended } = playback;
  const [k, setK] = useState<number>(LAYERED_LAB_DEFAULTS.k);
  const [view, setView] = useState<LayeredViewMode>(LAYERED_LAB_DEFAULTS.view);
  const [selectedMeasureId, setSelectedMeasureId] = useState<string>(score.measures[0].id);

  const handleMeasureChange = useCallback((measureId: string) => {
    setSelectedMeasureId(measureId);
  }, []);

  const coarse = useCoarseBeatPosition(
    score,
    playback.clock,
    playback.playing,
    playback.revision,
    finish,
    handleMeasureChange,
  );

  const selectedMeasure = useMemo(
    () => score.measures.find(measure => measure.id === selectedMeasureId) ?? score.measures[0],
    [score.measures, selectedMeasureId],
  );

  const handlePlayPause = useCallback(() => {
    if (ended) setSelectedMeasureId(score.measures[0].id);
    void playPause();
  }, [ended, playPause, score.measures]);

  const handleStop = useCallback(() => {
    stopPlayback();
    setSelectedMeasureId(score.measures[0].id);
  }, [score.measures, stopPlayback]);

  const handleSeek = useCallback((beat: number, measureId?: string) => {
    seekBeat(beat);
    if (measureId) setSelectedMeasureId(measureId);
  }, [seekBeat]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' && event.key !== ' ') return;
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], dialog[open]')) return;
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      handlePlayPause();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handlePlayPause]);

  const measureEnd = measureEndBeat(selectedMeasure);

  return (
    <section className="layered-lab" data-view={view} aria-label={LAYERED_COPY.panelAria}>
      <LayeredToolbar
        bpm={playback.bpm}
        k={k}
        view={view}
        status={playback.status}
        ended={playback.ended}
        melodyEnabled={playback.melodyEnabled}
        metronomeEnabled={playback.metronomeEnabled}
        onPlayPause={handlePlayPause}
        onStop={handleStop}
        onBpmChange={playback.setBpm}
        onKChange={setK}
        onViewChange={setView}
        onMelodyChange={playback.setMelodyEnabled}
        onMetronomeChange={playback.setMetronomeEnabled}
      />

      {playback.audioUnavailable && (
        <p className="layered-alert" role="status">{LAYERED_COPY.audioUnavailable}</p>
      )}

      <div className="layered-stage">
        <section className="layered-panel layered-global-panel" aria-label={LAYERED_COPY.globalTitle}>
          <header className="layered-panel-head">
            <div className="layered-panel-title">
              <span className="layered-step" aria-hidden="true">01</span>
              <div>
                <h2>{LAYERED_COPY.globalTitle}</h2>
                <p>{LAYERED_COPY.globalSubtitle}</p>
              </div>
            </div>
            <div className="layered-panel-meta">
              <Badge className="layered-badge layered-badge--formula">
                width = max({LAYERED_LAYOUT_CONFIG.minWidth}, {LAYERED_LAYOUT_CONFIG.baseWidth} × dur<sup>{formatKValue(k)}</sup>)
              </Badge>
              <Badge className="layered-badge layered-badge--accent">k = {formatKValue(k)}</Badge>
            </div>
          </header>
          <LayeredGlobalScore
            score={score}
            k={k}
            activeMeasureId={selectedMeasure.id}
            activeEventId={coarse.event.id}
            clock={playback.clock}
            playing={playback.playing}
            revision={playback.revision}
            view={view}
            onSeek={handleSeek}
          />
          <p className="layered-panel-foot">{LAYERED_COPY.globalHint}</p>
        </section>

        <section className="layered-panel layered-zoom-panel" aria-label={LAYERED_COPY.zoomTitle}>
          <header className="layered-panel-head">
            <div className="layered-panel-title">
              <span className="layered-step" aria-hidden="true">02</span>
              <div>
                <h2>{LAYERED_COPY.zoomTitle}</h2>
                <p>{LAYERED_COPY.zoomSubtitle}</p>
              </div>
            </div>
            <div className="layered-panel-meta">
              <Badge className="layered-badge layered-badge--solid">
                {LAYERED_COPY.zoomBadgePrefix}第 {selectedMeasure.number} 小节 · {selectedMeasure.title}
              </Badge>
              <span className="layered-range-text">
                第 {formatCompactBeats(selectedMeasure.startBeat)}–{formatCompactBeats(measureEnd)} 拍
              </span>
            </div>
          </header>
          <LayeredZoomStrip
            score={score}
            measureId={selectedMeasure.id}
            view={view}
            clock={playback.clock}
            playing={playback.playing}
            revision={playback.revision}
            onSeek={handleSeek}
          />
          <p className="layered-panel-foot">{viewModeHint(view)}</p>
        </section>
      </div>

      <LayeredDesignNotes score={score} k={k} measure={selectedMeasure} />

      <p className="layered-sr-only" role="status" aria-live="polite">
        {`当前第 ${selectedMeasure.number} 小节，第 ${formatCompactBeats(selectedMeasure.startBeat)} 到 ${formatCompactBeats(measureEnd)} 拍，${viewModeHint(view)}`}
      </p>
    </section>
  );
};

export default LayeredLayoutLab;
