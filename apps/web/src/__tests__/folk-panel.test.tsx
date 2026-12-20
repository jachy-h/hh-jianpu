import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { NoteView } from '@hh-jianpu/score-view';
import { parse } from '@hh-jianpu/core';
import { FolkPanel } from '../components/Editor/FolkPanel';

it('shows the selected attachment and renders its rotation on the score', () => {
  const value = '1{拉弓,0,0,120,30}2 3 4 |';
  const panel = renderToStaticMarkup(<FolkPanel value={value} cursor={0} apply={() => {}} />);
  expect(panel).toContain('移除拉弓');
  const note = parse(value).score!.measures[0].notes[0];
  const svg = renderToStaticMarkup(<svg><NoteView note={note} x={30} y={60} index={0}
    isActive={false} isPlayed={false} /></svg>);
  expect(svg).toContain('拉弓');
  expect(svg).toContain('rotate(30)');
});
