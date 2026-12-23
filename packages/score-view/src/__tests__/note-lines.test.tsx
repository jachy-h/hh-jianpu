import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import NoteView from '../NoteView.js';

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
