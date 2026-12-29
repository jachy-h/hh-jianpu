import { parse, createLayout } from '@hh-jianpu/core';
import { ScoreExcerpt } from '@hh-jianpu/score-view/excerpt';
import { renderToStaticMarkup } from 'react-dom/server';

export function scorePages(source: string, rows: number, version: string) {
  const { score } = parse(source);
  if (!score?.measures.length || !Number.isInteger(rows) || rows < 1)
    throw Error('曲谱或行数无效');
  const noteFontSize = 30;
  const layout = createLayout(score, {
    width: 1080,
    noteFontSize,
    marginTop: 32,
    measuresPerLine: 4,
    respectSourceLineBreaks: false,
  });
  const width = Math.max(1080, layout.width);
  if (layout.lines.length > 500) throw Error('单份曲谱最多支持 500 行');
  const body = renderToStaticMarkup(
    <ScoreExcerpt score={score} layout={layout} noteFontSize={noteFontSize} />,
  ).replace(/var\(--hh-[^)]+\)/g, '#2F3542');
  const occurrences = new Map<number, number>();
  const result = [];
  for (let i = 0; i < layout.lines.length; i += rows) {
    const top = i === 0 ? 0 : Math.floor(layout.lines[i].y - 12);
    const bottom = layout.lines[i + rows]
      ? Math.floor(layout.lines[i + rows].y - 12)
      : Math.ceil(layout.height);
    const height = bottom - top;
    const anchors = layout.lines.slice(i, i + rows).flatMap((line) =>
      line.measures.map((m) => {
        const number = m.measure.number,
          n = occurrences.get(number) ?? 0;
        occurrences.set(number, n + 1);
        return 'score-' + version + '-' + number + '-' + n;
      }),
    );
    result.push({
      anchors,
      width,
      height,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 ${top} ${width} ${height}">${body}</svg>`,
    });
  }
  return result;
}
