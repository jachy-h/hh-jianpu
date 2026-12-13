import type { PlaybackStatus, Score } from '@hh-jianpu/core';
import type { TransposeLabMode } from './transposeLab';

export type AuditionSide = 'original' | 'converted';

export interface AuditionTarget {
  readonly section: string;
  readonly side: AuditionSide;
}

export type AuditionState = { readonly stage: 'idle' }
  | { readonly stage: 'preparing' | 'error'; readonly target: AuditionTarget }
  | { readonly stage: 'playing'; readonly target: AuditionTarget; readonly activeNotes: number[] };

/** 重记谱只换读法；波音等隐含音也沿用原谱音高。 */
export function getTransposeAuditionScore(original: Score, preview: Score, mode: TransposeLabMode, side: AuditionSide): Score {
  return side === 'original' || mode === 'rewrite-key' ? original : preview;
}

interface AuditionPlayer {
  setMetronomeEnabled(enabled: boolean): void;
  setStatusChangeCallback(callback: (status: PlaybackStatus) => void): void;
  setNoteHighlightCallback(callback: (index: number, activeIndices?: number[]) => void): void;
  loadScore(score: Score): void;
  play(): Promise<void>;
  stop(): void;
  dispose(): void;
}

/** 一次只试听一份；切换或停止时忽略之前尚未完成的异步播放。 */
export function createTransposeAudition(makePlayer: () => AuditionPlayer, report: (state: AuditionState) => void) {
  let player: AuditionPlayer | undefined;
  let generation = 0;
  return {
    async play(target: AuditionTarget, score: Score): Promise<void> {
      const request = ++generation;
      try {
        if (!player) {
          player = makePlayer();
          player.setMetronomeEnabled(false);
        }
        // loadScore 会先停止旧音符，再把原谱或当前预览谱交给播放器。
        player.loadScore(score);
        report({ stage: 'preparing', target });
        let started = false;
        let playing = false;
        player.setStatusChangeCallback(status => {
          if (request !== generation) return;
          playing = status === 'playing';
          if (status === 'playing') {
            started = true;
            report({ stage: 'playing', target, activeNotes: [] });
          } else if (status === 'idle') {
            report({ stage: 'idle' });
          }
        });
        player.setNoteHighlightCallback((index, activeIndices) => {
          if (request !== generation || !playing) return;
          const activeNotes = activeIndices ? [...activeIndices] : index < 0 ? [] : [index];
          report({ stage: 'playing', target, activeNotes });
        });
        await player.play();
        if (request === generation && !started) throw new Error('试听未开始');
      } catch {
        if (request !== generation) return;
        generation++;
        player?.stop();
        report({ stage: 'error', target });
      }
    },
    stop(): void {
      generation++;
      player?.stop();
      report({ stage: 'idle' });
    },
    dispose(): void {
      generation++;
      player?.dispose();
      player = undefined;
    },
  };
}
