import { NATURAL_NOTES, TWELVE_HOLE_EXAMPLE } from '../utils/harmonicaFingering';
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HarmonicaDiagram } from '../components/InstrumentFollow/HarmonicaDiagram';
import { findFollowNote, prepareFollowScore } from '../utils/instrumentFollow';
import { getHarmonicaFingering, HARMONICA_EXAMPLE } from '../utils/harmonicaFingering';

const findHarmonicaNote = (frames: Parameters<typeof findFollowNote>[0], beat: number) => {
  const note = findFollowNote(frames, beat);
  return note && { ...note, fingering: getHarmonicaFingering(note.midi) };
};

describe('口琴跟谱', () => {
  it('在十二孔的吹吸两行内标出按键音，并在升半音时点亮对应音符和推键', () => {
    const { frames } = prepareFollowScore(HARMONICA_EXAMPLE);
    const note = findFollowNote(frames, 2.2);
    const html = renderToStaticMarkup(createElement(HarmonicaDiagram, { chromatic:true, note, playing: true }));
    const released = renderToStaticMarkup(createElement(HarmonicaDiagram, { chromatic:true, note: null, playing: false }));
    expect(html.match(/<td>/g)).toHaveLength(24);
    expect(html.match(/class="harmonica-note"/g)).toHaveLength(24);
    expect(html).not.toContain('data-slide="false"');
    expect(released.match(/class="harmonica-note"/g)).toHaveLength(24);
    expect(released).not.toContain('data-slide="true"');
    expect(html).toContain('<th scope="col">12</th>');
    expect(html).toContain('data-slide="true" aria-current="true" aria-label="按推键，#2"');
    expect(released).toContain('aria-label="1，低 1 个八度"><span class="harmonica-octave" data-position="below"');
    expect(released).toContain('aria-label="1，高 1 个八度"><span class="harmonica-octave" data-position="above"');
    expect(html).toContain('aria-label="按推键，#1，低 1 个八度"');
    expect(html).toContain('aria-label="按推键，#3，低 1 个八度"');
    expect(html).toContain('data-pressed="true">推键 · 按下');
  });

  it('以 5 孔区分吹、吸和按键吸，不把简谱数字当孔号', () => {
    const { score, frames } = prepareFollowScore(HARMONICA_EXAMPLE);
    expect(score?.metadata.tempo).toBe(72);
    expect(findHarmonicaNote(frames, 0.2)).toMatchObject({ index: 0, pitch: 'C5', fingering: { hole: 5, breath: 'blow', slide: false } });
    expect(findHarmonicaNote(frames, 1.2)).toMatchObject({ pitch: 'D5', fingering: { hole: 5, breath: 'draw', slide: false } });
    expect(findHarmonicaNote(frames, 2.2)).toMatchObject({ pitch: 'D♯5', fingering: { hole: 5, breath: 'draw', slide: true } });
    expect(findHarmonicaNote(frames, 3.2)).toBeNull();
  });

  it('用实际音高读取调号和八度，并保留超出音域的提示', () => {
    const { frames } = prepareFollowScore("调号：D\nQ 1 1' 1'' 0 |");
    expect(findHarmonicaNote(frames, 0.2)).toMatchObject({ pitch: 'D4', fingering: { hole: 1, breath: 'draw' } });
    expect(findHarmonicaNote(frames, 1.2)).toMatchObject({ pitch: 'D5', fingering: { hole: 5, breath: 'draw' } });
    expect(findHarmonicaNote(frames, 2.2)).toMatchObject({ pitch: 'D6', fingering: { hole: 9, breath: 'draw' } });
    const low = prepareFollowScore('调号：C\nQ 1, - 0 0 |');
    expect(findHarmonicaNote(low.frames, 0.2)).toMatchObject({ pitch: 'C3', fingering: null });
  });

  it('覆盖从 C4 到 D7 的全部半音，并优先不用按键的等音孔位', () => {
    for (let midi = 60; midi <= 98; midi++) expect(getHarmonicaFingering(midi)).not.toBeNull();
    expect(getHarmonicaFingering(59)).toBeNull();
    expect(getHarmonicaFingering(99)).toBeNull();
    expect(getHarmonicaFingering(65)).toEqual({ hole: 2, breath: 'draw', slide: false });
    expect(getHarmonicaFingering(84)).toEqual({ hole: 9, breath: 'blow', slide: false });
    expect(getHarmonicaFingering(98)).toEqual({ hole: 12, breath: 'draw', slide: true });
  });

  it('延音留在同一孔，休止和曲终清空', () => {
    const { frames } = prepareFollowScore("Q 1' - 0 2' |");
    expect(findHarmonicaNote(frames, -0.01)).toBeNull();
    expect(findHarmonicaNote(frames, 1.6)).toMatchObject({ pitch: 'C5', fingering: { hole: 5 } });
    expect(findHarmonicaNote(frames, 2)).toBeNull();
    expect(findHarmonicaNote(frames, 3.2)).toMatchObject({ pitch: 'D5' });
    expect(findHarmonicaNote(frames, 4)).toBeNull();
  });

  it('双声部只跟上声部，包括旋律休止但伴奏有音时', () => {
    const { score, frames } = prepareFollowScore('Q[upper] 3 0 2 1 |\nQ[lower] 1 - 4 4 |');
    expect(score?.secondaryVoice).toBeDefined();
    expect(findHarmonicaNote(frames, 0.2)).toMatchObject({ pitch: 'E4' });
    expect(findHarmonicaNote(frames, 1.2)).toBeNull();
  });

  it('按演奏次序跟随反复记号，仍定位同一谱面音符', () => {
    const { frames } = prepareFollowScore("Q ||: 1' 2' 0 0 :|| 3' - - - ||");
    expect(findHarmonicaNote(frames, 0.2)).toMatchObject({ index: 0, pitch: 'C5' });
    expect(findHarmonicaNote(frames, 4.2)).toMatchObject({ index: 0, pitch: 'C5' });
    expect(findHarmonicaNote(frames, 8.2)).toMatchObject({ index: 4, pitch: 'E5' });
  });

  it('不尝试播放空谱或没有主旋律的谱子', () => {
    for (const source of ['', 'Q 0 0 0 0 |', 'Q[upper] 0 0 0 0 |\nQ[lower] 1 2 3 4 |']) {
      expect(prepareFollowScore(source)).toMatchObject({ score: null, frames: [], error: expect.any(String) });
    }
  });
});

it('默认十二孔图仅显示吹吸，内置练习第 5 孔可直接演奏', () => {
  const {frames}=prepareFollowScore(TWELVE_HOLE_EXAMPLE);
  const note=findFollowNote(frames,0.1);
  const html=renderToStaticMarkup(createElement(HarmonicaDiagram,{note,playing:true}));
  expect(html).not.toContain('推键');
  expect(html).not.toContain('半音阶');
  expect(html).toContain('5 孔 吹');
  expect(html.match(/<td>/g)).toHaveLength(24);
  expect(frames.every(f=>!f.note || NATURAL_NOTES.has(f.note.midi))).toBe(true);
});
