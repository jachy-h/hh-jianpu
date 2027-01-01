import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import { wrapPostcardTitle } from '../components/Postcard/postcardText';
import { PracticeArtworkPicker } from '../components/ShareCard/PracticeArtworkPicker';
import { PracticePostcard } from '../components/ShareCard/PracticePostcardView';
import {
  createPracticeRhythm, PRACTICE_RHYTHM_ARROW_SIZE, PRACTICE_RHYTHM_BEAT_WIDTH,
  PRACTICE_RHYTHM_GRID_WIDTH, PRACTICE_RHYTHM_SPACE,
} from '../components/ShareCard/practicePostcardAnnotations';
import {
  DEFAULT_PRACTICE_CARD_ARTWORK_ID, initialCardLayout, createPracticePostcardPages, formatPracticePostcardCaption,
  getPracticePostcardFooterLeft, resolvePracticeCardArtwork, resolvePracticePostcardTitle,
} from '../components/ShareCard/practicePostcard';
import {
  PRACTICE_CARD_ARTWORK_HINT, PRACTICE_CARD_ARTWORK_TITLE, PRACTICE_CARD_STAMP_LABEL,
  PRACTICE_CARD_TITLE, practiceCardFileName,
} from '../components/ShareCard/share-card-utils';
import { XIAO_ARTWORKS } from '../components/Player/result-templates/xiaoArtworks';
import { communityText } from '../communityScoresConfig';

const FOUR_MEASURES = '1 1 5 5 | 6 6 5 - | 4 4 3 3 | 2 2 1 - |';
const LYRICS = 'C 一 闪 一 闪 亮 晶 晶 满 天 都 是 小 星 星';
const SONG_BIE = `---
标题：送别
调号：C
拍号：4/4
速度： 68
---

Q 5 3/5/ 1'. 7/ | 6 1' 5 - | 5 2/3/ 4. 7,/ | 1 - - - |
C _ _ _ _ _ _ _ _ _ _ _ _ _ _
C2 _ _ _ _ _ _ _ _ _ _ _ _ _ _

Q 5 (3/5/) 1' - | 6 (1'/6/) 5 - | 5 (1/2/) 3 (2/1/) | 2 - - - |
C 长亭_外， 古道_边 芳草_碧连_天
C2 长亭_外， 古道_边 芳草_碧连_天

Q 5 (3/5/) 1'. 7/ | 6 1' 5 - | 5 (2/3/) 4. 7,/ | 1 - - - |
C 晚风_拂柳笛声残 夕阳_山外山
C2 问君_此去几时来 来时_莫徘徊

Q 6 1' 1' - | 7 (6/7/) 1' - | (6/7/) (1'/6/) (6/5/) (3/1/) | 2 - - - |
C 天之涯 地之_角 知_交_半_零_落
C2 天之涯 地之_角 知_交_半_零_落

Q 5 (3/5/) 1'. 7/ | 6 1' 5 - | 5 (2/3/) 4. 7,/ | 1 - - - |
C 一壶_浊酒尽余欢 今宵_别梦寒
C2 人生_难得是聚欢 唯有_别离多`;

function parseScore(source: string) {
  const { score, errors } = parse(source);
  expect(errors).toEqual([]);
  if (!score) throw new Error('测试谱面解析失败');
  return score;
}

function arrowLength(points: string) {
  const [tip, left, right] = points.split(' ').map(point => point.split(',').map(Number));
  const base = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
  return Math.hypot(tip[0] - base[0], tip[1] - base[1]);
}

function rhythmBeatSpans(measure: { readonly beats: readonly { readonly path: string }[] }) {
  return measure.beats.map(({ path }) => {
    const points = (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    const xs = points.filter((_, index) => index % 2 === 0);
    return { first: xs[0], last: xs[xs.length - 1] };
  });
}

function longSong(blocks: number) {
  return parseScore(Array.from({ length: blocks }, () => `Q ${FOUR_MEASURES}\n${LYRICS}`).join('\n'));
}

describe('分享练习卡', () => {
  it('短曲使用较大字号，按源码换行时保留短行', () => {
    const score = parseScore('Q 1 2 3 4 |\nQ 4 3 2 1 |');
    const layout = initialCardLayout(score);
    expect(layout.noteSize).toBeGreaterThan(initialCardLayout(longSong(6)).noteSize);
    expect(layout.pageMargin).toBe(56);
    expect(layout.showBackground).toBe(false);
    expect(createPracticePostcardPages(score, { layout })[0].page.layout.lines).toHaveLength(1);
    const pages = createPracticePostcardPages(score, { layout: { ...layout, respectSourceLineBreaks: true } });
    expect(pages[0].page.layout.lines).toHaveLength(2);
  });
  it.each(['natural', 'aligned', 'time'] as const)('按 %s 排版分页，应用字号、行距及歌词设置', layoutMode => {
    const score = longSong(6);
    const layout = { ...initialCardLayout(score), layoutMode, columns: 2, noteSize: 24,
      staffGap: 16, showLyrics: false, respectSourceLineBreaks: true };
    const pages = createPracticePostcardPages(score, { layout, showSolfege: true });
    expect(pages.reduce((n, item) => n + item.page.count, 0)).toBe(score.measures.length);
    for (const { page } of pages) {
      expect(page.settings.noteSize).toBe(24);
      expect(page.settings.spacing?.staffGap).toBe(16);
      expect(page.layout.lines.every(line => line.measures.length <= 2)).toBe(true);
      expect(page.score.measures.every(m => !m.lyrics)).toBe(true);
    }
    expect(score.measures[0].lyrics).toBeTruthy();
  });
  it('列表分享打印入口文案统一为分享/打印-练习卡', () => {
    expect(communityText.practiceCard).toBe('分享/打印-练习卡');
    expect(PRACTICE_CARD_TITLE).toBe('分享/打印-练习卡');
  });

  it('曲名优先使用谱面元数据，缺失时回退列表曲名和未命名曲谱', () => {
    const withTitle = parseScore('---\nTitle: 小星星\n---\nQ 1 2 3 4 |');
    expect(resolvePracticePostcardTitle(withTitle, '列表曲名')).toBe('小星星');
    const withoutTitle = parseScore('Q 1 2 3 4 |');
    expect(resolvePracticePostcardTitle(withoutTitle, '列表曲名')).toBe('列表曲名');
    expect(resolvePracticePostcardTitle(withoutTitle, '   ')).toBe('未命名曲谱');
  });

  it('标题按每行 9 字换行，超长截断在第二行', () => {
    expect(wrapPostcardTitle('小星星')).toEqual(['小星星']);
    expect(wrapPostcardTitle('一二三四五六七八九十')).toEqual(['一二三四五六七八九', '十']);
    expect(wrapPostcardTitle('一二三四五六七八九十一二三四五六七八')).toEqual(['一二三四五六七八九', '十一二三四五六七八']);
    expect(wrapPostcardTitle('一二三四五六七八九十一二三四五六七八', 9)).toEqual(['一二三四五六七八九', '十一二三四五六七八']);
    expect(wrapPostcardTitle('一二三四五六七八九十一二三四五六七八九')).toEqual(['一二三四五六七八九', '十一二三四五六七…']);
  });

  it('单页完整谱卡显示全谱小节数与品牌站点', () => {
    const score = parseScore(`Q ${FOUR_MEASURES}\n${LYRICS}`);
    const pages = createPracticePostcardPages(score, { title: '列表标题', createdAt: new Date(2026, 11, 17).getTime() });
    expect(pages).toHaveLength(1);
    expect(pages[0].page).toMatchObject({ index: 0, pageCount: 1, start: 0, count: 4, total: 4, compact: false });
    expect(pages[0].page.settings.paper).toMatchObject({ width: 648, height: 864 });
    expect(pages[0].title).toBe('列表标题');
    expect(pages[0].caption).toBe('全谱 · 4 小节');
    expect(pages[0].footerLeft).toBe('哈哈简谱 · hh-jianpu.jinyu.cool');
  });

  it('页面边距可调，页眉、分隔线和页脚使用同一左右边距', () => {
    const score = parseScore(`Q ${FOUR_MEASURES}`);
    const pages = createPracticePostcardPages(score, {
      layout: { ...initialCardLayout(score), pageMargin: 72 },
    });
    expect(pages[0].page.settings.margin).toBe(72);
    const html = renderToStaticMarkup(<PracticePostcard data={pages[0]} artwork="data:image/jpeg;base64,test" />);
    expect(html).toContain('x="72" y="52"');
    expect(html).toContain('x="72" y="127"');
    expect(html).toContain('M72 171H576M72 803H576');
    expect(html).toContain('x="72" y="833"');
  });

  it('练习卡使用纯白纸面，关闭邮票后不绘制插画、标签和邮戳', () => {
    const score = parseScore(`Q ${FOUR_MEASURES}`);
    const pages = createPracticePostcardPages(score, { layout: initialCardLayout(score) });
    const html = renderToStaticMarkup(<PracticePostcard data={pages[0]} artwork="data:image/jpeg;base64,test" />);
    expect(html).toContain('fill="#ffffff"');
    expect(html).not.toContain('feTurbulence');
    expect(html).not.toContain('#f8f3e7');
    expect(html).toContain('data-postcard-artwork');

    const hidden = createPracticePostcardPages(score, { showStamp: false });
    expect(hidden[0].showStamp).toBe(false);
    const hiddenHtml = renderToStaticMarkup(<PracticePostcard data={hidden[0]} artwork="data:image/jpeg;base64,test" />);
    expect(hiddenHtml).not.toContain('data-postcard-artwork');
    expect(hiddenHtml).not.toContain(PRACTICE_CARD_STAMP_LABEL);
    expect(hiddenHtml).toContain('音乐明信片 · POSTCARD');

    const withBackground = createPracticePostcardPages(score, {
      layout: { ...initialCardLayout(score), showBackground: true },
    });
    expect(withBackground[0].showBackground).toBe(true);
    const backgroundHtml = renderToStaticMarkup(
      <PracticePostcard data={withBackground[0]} artwork="data:image/jpeg;base64,test" />,
    );
    expect(backgroundHtml).toContain('#f8f3e7');
    expect(backgroundHtml).toContain('feTurbulence');
  });

  it('本地上传的邮票只绘制图片本身，邮戳仍盖在图片上；内置插画保留票框与印字', () => {
    const score = parseScore(`Q ${FOUR_MEASURES}`);
    const custom = createPracticePostcardPages(score, { artworkSource: 'data:image/jpeg;base64,AAAA' });
    expect(custom[0].customStamp).toBe(true);
    const customHtml = renderToStaticMarkup(
      <PracticePostcard data={custom[0]} artwork="data:image/jpeg;base64,AAAA" />,
    );
    expect(customHtml).toContain('data-postcard-artwork');
    expect(customHtml).not.toContain(PRACTICE_CARD_STAMP_LABEL);
    expect(customHtml).not.toContain('#fffdf3');
    expect(customHtml).not.toContain('#395874');
    expect(customHtml).not.toContain('clip-path');
    expect(customHtml).not.toContain('stroke-dasharray="2 3"');
    expect(customHtml).toContain('translate(452 86) rotate(-14)');
    expect(customHtml.indexOf('translate(452 86) rotate(-14)')).toBeGreaterThan(customHtml.indexOf('data-postcard-artwork'));

    const builtIn = createPracticePostcardPages(score);
    expect(builtIn[0].customStamp).toBe(false);
    const builtInHtml = renderToStaticMarkup(
      <PracticePostcard data={builtIn[0]} artwork="data:image/jpeg;base64,test" />,
    );
    expect(builtInHtml).toContain(PRACTICE_CARD_STAMP_LABEL);
    expect(builtInHtml).toContain('#fffdf3');
    expect(builtInHtml).toContain('#395874');
    expect(builtInHtml).toContain('clip-path');
    expect(builtInHtml).toContain('translate(452 86) rotate(-14)');
    expect(builtInHtml.indexOf('translate(452 86) rotate(-14)')).toBeGreaterThan(builtInHtml.indexOf('data-postcard-artwork'));
  });

  it('《送别》使用自然排版与紧凑间距完整排入单页', () => {
    const score = parseScore(SONG_BIE);
    const pages = createPracticePostcardPages(score, { createdAt: new Date(2026, 11, 19).getTime() });
    expect(score.measures).toHaveLength(20);
    expect(pages).toHaveLength(1);
    const page = pages[0].page;
    expect(page).toMatchObject({ index: 0, pageCount: 1, start: 0, count: 20, total: 20, compact: false });
    expect(page.settings.noteSize).toBe(19);
    expect(page.layout.lines.map(line => line.measures.length)).toEqual([3, 3, 3, 3, 3, 3, 2]);
    expect(page.layout.height * page.scale).toBeLessThanOrEqual(864 - 184 - 72 + 0.001);
    expect(pages[0].caption).toBe('全谱 · 20 小节');
  });

  it.each([
    { showSolfege: true, showRhythm: false },
    { showSolfege: false, showRhythm: true },
    { showSolfege: true, showRhythm: true },
  ])('按选项 $showSolfege / $showRhythm 标注，保持《送别》的自然分行与音符横坐标', options => {
    const score = parseScore(SONG_BIE);
    const plain = createPracticePostcardPages(score);
    const annotated = createPracticePostcardPages(score, options);
    const geometry = (pages: typeof plain) => pages.flatMap(({ page }) => page.layout.lines.map(line =>
      line.measures.map(measure => [measure.measure.number, ...measure.notes.map(note => note.x)])));
    expect(geometry(annotated)).toEqual(geometry(plain));
    expect(annotated.reduce((sum, { page }) => sum + page.count, 0)).toBe(20);

    for (const data of annotated) {
      const { page } = data;
      expect(page.layout.height * page.scale).toBeLessThanOrEqual(864 - (page.compact ? 128 : 184) - 72 + 0.001);
      const html = renderToStaticMarkup(<PracticePostcard data={data} artwork="data:image/jpeg;base64,test" />);
      expect(html.includes('data-practice-solfege')).toBe(options.showSolfege);
      expect(html.includes('data-practice-rhythm')).toBe(options.showRhythm);
    }
  });

  it('双声部在变拍小节共享自然排版坐标，休止和延音仍按记谱时值落箭头', () => {
    const score = parseScore(`Q[upper] 1/2/ 3 - 0 | @6/8@ 1/2/3/ 4/.5// 6/ ||
Q[lower] 1 0 0 1 | @6/8@ 1. 0/ 0/ 1/ ||`);
    const [{ page }] = createPracticePostcardPages(score, { showSolfege: true, showRhythm: true });
    const [first, changed] = createPracticeRhythm(page.score, page.layout);
    expect(first.beats).toHaveLength(4);
    expect(changed.beats).toHaveLength(6);
    const measure = page.layout.lines[0].measures[0];
    const firstTip = first.beats[0].arrows[0].points.split(',')[0];
    expect(Number(firstTip)).toBeCloseTo(measure.notes[0].x + PRACTICE_RHYTHM_BEAT_WIDTH / 2);
    expect(first.beats[1].arrows).toMatchObject([{ rest: true }]);
    expect(first.beats[2].arrows).toMatchObject([{ rest: false }]);
  });

  it.each(['natural', 'aligned'] as const)('%s 模式节奏线按拍内最小细分分格独立绘制，拍间不连成折线', layoutMode => {
    const score = parseScore('Q 1 1 1 1 | 1/2/3/4/5/6/7/1\'/ | 1 2 3 4 |');
    const [{ page }] = createPracticePostcardPages(score, {
      showRhythm: true, layout: { ...initialCardLayout(score), noteSize: 18, layoutMode },
    });
    const rhythm = createPracticeRhythm(page.score, page.layout);
    const measures = page.layout.lines.flatMap(line => line.measures);
    expect(measures.every(measure => measure.timeGeometry === undefined)).toBe(true);
    expect(rhythm).toHaveLength(3);
    for (const [measureIndex, measure] of rhythm.entries()) {
      expect(measure.beats).toHaveLength(4);
      const anchors = measures[measureIndex].notes.filter((_, index) => index % (measureIndex === 1 ? 2 : 1) === 0);
      const spans = rhythmBeatSpans(measure);
      for (const [index, span] of spans.entries()) {
        expect(span.first).toBeCloseTo(anchors[index].x);
        expect(span.last - span.first).toBeCloseTo(PRACTICE_RHYTHM_BEAT_WIDTH);
      }
    }
  });

  it.each(['natural', 'aligned'] as const)('%s 模式十六分拍扩展到 4 格并保持 10px 完整箭头', layoutMode => {
    const score = parseScore('Q 0 0 1/2/ 3/5//5// |');
    const [{ page }] = createPracticePostcardPages(score, {
      showRhythm: true, layout: { ...initialCardLayout(score), noteSize: 18, layoutMode },
    });
    const [measure] = createPracticeRhythm(page.score, page.layout);
    const splits = rhythmBeatSpans(measure).map(span => span.last - span.first);
    expect(splits).toEqual([
      PRACTICE_RHYTHM_BEAT_WIDTH,
      PRACTICE_RHYTHM_BEAT_WIDTH,
      PRACTICE_RHYTHM_BEAT_WIDTH,
      PRACTICE_RHYTHM_GRID_WIDTH * 4,
    ]);
    expect(measure.beats[3].arrows.map(arrow => arrow.phase)).toEqual([0.5, 0.75, 1]);
    for (const beat of measure.beats) {
      for (const arrow of beat.arrows) {
        expect(arrowLength(arrow.points)).toBeCloseTo(PRACTICE_RHYTHM_ARROW_SIZE, 1);
      }
    }
  });

  it('time 模式节奏线按时值坐标连续绘制，相邻拍首尾相接', () => {
    const score = parseScore('Q 1 1 1 1 | 1/2/3/4/5/6/7/1\'/ | 1 2 3 4 |');
    const [{ page }] = createPracticePostcardPages(score, {
      showRhythm: true, layout: { ...initialCardLayout(score), noteSize: 18, layoutMode: 'time' },
    });
    const rhythm = createPracticeRhythm(page.score, page.layout);
    const measures = page.layout.lines.flatMap(line => line.measures);
    expect(measures.every(measure => measure.timeGeometry !== undefined)).toBe(true);
    expect(rhythm).toHaveLength(3);
    for (const [measureIndex, measure] of rhythm.entries()) {
      expect(measure.beats).toHaveLength(4);
      const anchors = measures[measureIndex].notes.filter((_, index) => index % (measureIndex === 1 ? 2 : 1) === 0);
      const spans = rhythmBeatSpans(measure);
      for (const [index, span] of spans.entries()) {
        expect(span.first).toBeCloseTo(anchors[index].x);
        expect(span.last).toBeGreaterThan(span.first);
        if (index < spans.length - 1) expect(span.last).toBeCloseTo(spans[index + 1].first);
      }
      const unitWidth = measures[measureIndex].timeGeometry?.pixelsPerBeat ?? 0;
      for (const span of spans) expect(span.last - span.first).toBeCloseTo(unitWidth);
    }
  });

  it('节奏线加粗并上移贴近对应音符与歌词', () => {
    const score = parseScore(SONG_BIE);
    const [data] = createPracticePostcardPages(score, { showRhythm: true });
    const html = renderToStaticMarkup(<PracticePostcard data={data} artwork="data:image/jpeg;base64,test" />);
    expect(html).toContain('stroke-width="2.4"');
    const line = data.page.layout.lines[0];
    const [first] = createPracticeRhythm(data.page.score, data.page.layout);
    expect(first.y).toBeLessThan(line.y + line.height - PRACTICE_RHYTHM_SPACE - 1);
  });

  it('跨页延音在前页小节末保留折线，箭头落在续页延音结束处', () => {
    const score = parseScore(`Q 1 2 3 4 | ${'- 2 3 4 | '.repeat(63)}`);
    const [first, second] = createPracticePostcardPages(score, { showRhythm: true });
    expect(second).toBeDefined();
    expect(first.rhythmContinuation?.upper).toBe(true);
    const front = createPracticeRhythm(first.page.score, first.page.layout, first.rhythmContinuation);
    const back = createPracticeRhythm(second.page.score, second.page.layout, second.rhythmContinuation);
    expect(front[front.length - 1].beats[3].arrows).toEqual([]);
    expect(back[0].beats[0].arrows).toMatchObject([{ phase: 1, rest: false }]);
  });

  it('长曲按整行分页，所有小节完整保留且页高不溢出', () => {
    const score = longSong(16);
    expect(score.measures).toHaveLength(64);
    const pages = createPracticePostcardPages(score, { createdAt: new Date(2026, 11, 17).getTime() });
    expect(pages.length).toBeGreaterThan(1);
    expect(pages[0].page.start).toBe(0);
    expect(pages.reduce((sum, page) => sum + page.page.count, 0)).toBe(score.measures.length);
    for (const [index, data] of pages.entries()) {
      const { page } = data;
      expect(page.index).toBe(index);
      expect(page.pageCount).toBe(pages.length);
      expect(page.compact).toBe(index > 0);
      if (index > 0) expect(page.start).toBe(pages[index - 1].page.start + pages[index - 1].page.count);
      const last = pages[index + 1];
      if (last) expect(page.start + page.count).toBe(last.page.start);
      const scoreTop = index === 0 ? 184 : 128;
      expect(page.layout.height * page.scale).toBeLessThanOrEqual(864 - scoreTop - 72 + 0.001);
      expect(data.caption).toBe(`全谱 · 64 小节 · ${index + 1}/${pages.length}`);
    }
    const lastPage = pages[pages.length - 1].page;
    expect(lastPage.start + lastPage.count).toBe(64);
  });

  it('续页使用紧凑页眉并显示页码，首页保留完整抬头与邮票邮戳', () => {
    const score = longSong(16);
    const pages = createPracticePostcardPages(score, { createdAt: new Date(2026, 11, 17).getTime() });
    const first = renderToStaticMarkup(<PracticePostcard data={pages[0]} artwork="data:image/jpeg;base64,test" />);
    expect(first).toContain('音乐明信片 · POSTCARD');
    expect(first).toContain('音乐明信片 · POSTCARD');
    expect(first).toContain('2026.12.17');
    expect(first).toContain('全谱 · 64 小节 · 1/' + pages.length);
    expect(first).toContain('哈哈简谱');
    expect(first).toContain('一');
    expect(first).toContain('data-postcard-artwork');
    const second = renderToStaticMarkup(<PracticePostcard data={pages[1]} artwork="data:image/jpeg;base64,test" />);
    expect(second).toContain('音乐明信片 · 续页');
    expect(second).toContain(`第 2 / ${pages.length} 页`);
    expect(second).not.toContain('POSTCARD');
    expect(second).toContain(`全谱 · 64 小节 · 2/${pages.length}`);
  });

  it('页脚优先保留署名并附站点', () => {
    const score = parseScore(`---\nTitle: 小星星\n---\nQ ${FOUR_MEASURES}`);
    expect(getPracticePostcardFooterLeft(score)).toBe('哈哈简谱 · hh-jianpu.jinyu.cool');
    const withCredit = parseScore(`Q ${FOUR_MEASURES}`);
    withCredit.metadata.custom = { ...withCredit.metadata.custom, 作曲: '佚名' };
    expect(getPracticePostcardFooterLeft(withCredit)).toBe('佚名 · hh-jianpu.jinyu.cool');
    expect(formatPracticePostcardCaption(12, 0, 1)).toBe('全谱 · 12 小节');
    expect(formatPracticePostcardCaption(12, 1, 3)).toBe('全谱 · 12 小节 · 2/3');
  });

  it('无音符或单小节过宽时无法排入练习卡', () => {
    const empty = { ...parseScore('Q 0 0 0 0 |'), measures: [] };
    expect(createPracticePostcardPages(empty)).toEqual([]);
    const wide = parseScore(`Q ${Array(16).fill('#1//').join(' ')} |`);
    expect(createPracticePostcardPages(wide)).toEqual([]);
  });

  it('练习卡文件名按单页/多页生成并清理非法字符', () => {
    expect(practiceCardFileName('小星星')).toBe('小星星-练习卡.png');
    expect(practiceCardFileName('小星星', 0, 3)).toBe('小星星-练习卡-1.png');
    expect(practiceCardFileName('小星星', 2, 3)).toBe('小星星-练习卡-3.png');
    expect(practiceCardFileName('   ')).toBe('未命名曲谱-练习卡.png');
    expect(practiceCardFileName('a/b:c*?"<>|')).toBe('a_b_c______-练习卡.png');
  });

  it('默认插画保持月下箫声，支持选择插画池任意插画并回退未知 id', () => {
    expect(DEFAULT_PRACTICE_CARD_ARTWORK_ID).toBe('xiao-08-moonlit-roof');
    expect(resolvePracticeCardArtwork().id).toBe(DEFAULT_PRACTICE_CARD_ARTWORK_ID);
    expect(resolvePracticeCardArtwork('')).toEqual(resolvePracticeCardArtwork());
    for (const artwork of XIAO_ARTWORKS) {
      expect(resolvePracticeCardArtwork(artwork.id)).toBe(artwork);
    }
    expect(resolvePracticeCardArtwork('not-exist').id).toBe(DEFAULT_PRACTICE_CARD_ARTWORK_ID);
  });

  it('插画选择器展示插画池全部插画并标记当前选中项', () => {
    const html = renderToStaticMarkup(
      <PracticeArtworkPicker selectedId={DEFAULT_PRACTICE_CARD_ARTWORK_ID} onSelect={() => {}}
        customStamps={[]} onCustomStampsChange={() => {}} />,
    );
    expect(html).toContain(PRACTICE_CARD_ARTWORK_TITLE);
    expect(html).toContain(PRACTICE_CARD_ARTWORK_HINT);
    for (const artwork of XIAO_ARTWORKS) {
      expect(html).toContain(`aria-label="选择插画：${artwork.label}"`);
    }
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toMatch(new RegExp(`aria-pressed="true"[^>]*aria-label="选择插画：${XIAO_ARTWORKS.find(item => item.id === DEFAULT_PRACTICE_CARD_ARTWORK_ID)?.label}"`));

    const chosen = XIAO_ARTWORKS[2];
    const selectedHtml = renderToStaticMarkup(
      <PracticeArtworkPicker selectedId={chosen.id} onSelect={() => {}}
        customStamps={[]} onCustomStampsChange={() => {}} />,
    );
    expect(selectedHtml).toMatch(new RegExp(`aria-pressed="true"[^>]*aria-label="选择插画：${chosen.label}"`));
  });

  it('练习卡邮票渲染所选插画并保留月下练谱印章文字', () => {
    const score = parseScore(`Q ${FOUR_MEASURES}`);
    const pages = createPracticePostcardPages(score, { createdAt: new Date(2026, 11, 17).getTime() });
    const chosen = resolvePracticeCardArtwork(XIAO_ARTWORKS[2].id);
    const html = renderToStaticMarkup(<PracticePostcard data={pages[0]} artwork={chosen.source} />);
    expect(html).toContain(`href="${chosen.source}"`);
    expect(html).toContain(PRACTICE_CARD_STAMP_LABEL);
  });
});
