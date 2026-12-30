import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import NoteView from '../NoteView.js';

it.each([['sharp', '♯', 4], ['flat', '♭', 7]] as const)('将 %s 画在数字左上方，并让高八度点对准数字', (accidental, glyph, pitch) => {
  const html = renderToStaticMarkup(
    <NoteView note={{ type: 'note', pitch, accidental, octave: 1, duration: { base: 4, dots: 0 }, dot: false }}
      x={50} y={50} index={0} isActive={false} isPlayed={false} />,
  );
  const symbol = html.match(new RegExp(`<text x="([^"]+)" y="([^"]+)"[^>]*>${glyph}</text>`));
  expect(Number(symbol?.[1])).toBeLessThan(50);
  expect(Number(symbol?.[2])).toBeLessThan(50);
  expect(html).toMatch(new RegExp(`<text x="50" y="50"[^>]+>${pitch}</text>`));
  expect(html).toContain('<circle cx="50"');
});

it('持续颤音按谱面宽度绘制 tr 与波浪线', () => {
  const render = (width: number) => renderToStaticMarkup(
    <NoteView note={{ type: 'note', pitch: 5, octave: 0, duration: { base: 4, dots: 0 }, dot: false, trillType: 'sustained' }}
      x={50} y={50} index={0} isActive={false} isPlayed={false} trillWidth={width} />,
  );
  expect(render(20)).toContain('>tr</text>');
  expect(render(100).split('q').length).toBeGreaterThan(render(20).split('q').length);
});

describe('三十二分音符减时线', () => {
  it('独立音符绘制三条减时线', () => {
    const html = renderToStaticMarkup(
      <NoteView
        note={{ type: 'note', pitch: 5, octave: 0, duration: { base: 32, dots: 0 }, dot: false }}
        x={50}
        y={50}
        index={0}
        isActive={false}
        isPlayed={false}
      />,
    );
    expect(html.match(/<line /g) ?? []).toHaveLength(3);
  });

  it('独立休止符绘制三条减时线', () => {
    const html = renderToStaticMarkup(
      <NoteView
        note={{ type: 'rest', duration: { base: 32, dots: 0 } }}
        x={50}
        y={50}
        index={0}
        isActive={false}
        isPlayed={false}
      />,
    );
    expect(html.match(/<line /g) ?? []).toHaveLength(3);
  });
});
