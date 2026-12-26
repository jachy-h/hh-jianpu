import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import { CLASSROOM_DEMOS, CLASSROOM_DEMO_LIST } from '../classroom/examples';
import { CLASSROOM_PAGES, CLASSROOM_PAGES_BY_SLUG, renderClassroomDocument } from '../classroom/render';
import { SYMBOL_GROUPS } from '../components/Help/symbol-reference-data';

const pageMarkup = (slug: string) => renderClassroomDocument(slug, {
  mode: 'build',
  scriptSrc: '/classroom-assets/classroom.js',
  styleHrefs: ['/classroom-assets/classroom.css'],
});

describe('独立简谱教室页面', () => {
  it('教室示例均可解析且没有诊断', () => {
    for (const demo of CLASSROOM_DEMO_LIST) {
      const result = parse(demo.source);
      expect(result.errors, demo.id).toEqual([]);
      expect(result.score, demo.id).not.toBeNull();
    }
    expect(Object.keys(CLASSROOM_DEMOS)).toEqual(expect.arrayContaining(['twinkle', 'rhythm', 'harmonica', 'xiao']));
  });

  it('所有教室页输出独立 HTML 文档、元信息与静态正文', () => {
    for (const page of CLASSROOM_PAGES) {
      const html = pageMarkup(page.slug);
      expect(html, page.slug).toContain('<!DOCTYPE html>');
      expect(html, page.slug).toContain('<title>');
      expect(html, page.slug).toContain(`<title>${page.title}</title>`);
      expect(html, page.slug).toContain(`<meta name="description" content="${page.description}" />`);
      expect(html, page.slug).toContain(`<link rel="canonical" href="https://hh-jianpu.jinyu.cool${page.path}" />`);
      expect(html, page.slug).toMatch(/"@type":"(LearningResource|CollectionPage)"/);
      expect(html, page.slug).toContain('<h1>');
      expect(html, page.slug).toContain('href="/score"');
      expect(html, page.slug).toContain('href="/labs"');
      expect(html, page.slug).not.toContain('href="/#/');
      expect(html, page.slug).toContain('<script type="module" src="/classroom-assets/classroom.js"></script>');
      expect(html, page.slug).toContain('<link rel="stylesheet" href="/classroom-assets/classroom.css" />');
      expect(html, page.slug).toContain('classroom-site');
    }
    expect(CLASSROOM_PAGES_BY_SLUG.get('')).toBeTruthy();
    expect(CLASSROOM_PAGES_BY_SLUG.get('harmonica')?.path).toBe('/classroom/harmonica/');
    expect(CLASSROOM_PAGES_BY_SLUG.get('xiao')?.path).toBe('/classroom/xiao/');
  });

  it('首页导航与内容页链接完整', () => {
    const hub = pageMarkup('');
    for (const slug of ['basics', 'symbols', 'rhythm', 'staff', 'harmonica', 'xiao']) {
      expect(hub).toContain(`href="/classroom/${slug}/"`);
    }
    expect(hub).toContain('简谱教室');
    expect(hub).toContain('零基础学简谱');
    expect(hub).toContain('口琴教室');
    expect(hub).toContain('洞箫教室');
  });

  it('简谱符号页包含完整符号表与逐个释义', () => {
    const html = pageMarkup('symbols');
    for (const group of SYMBOL_GROUPS) {
      expect(html).toContain(group.title);
      for (const symbol of group.symbols) {
        expect(html).toContain(symbol.description);
        expect(html).toContain(symbol.name);
      }
    }
  });

  it('基础、节奏、五线谱与乐器教室包含核心教学说明和静态图示', () => {
    const basics = pageMarkup('basics');
    expect(basics).toContain('认识数字 1–7 和唱名');
    expect(basics).toContain('高音点和低音点');
    expect(basics).toContain('data-demo-id="rhythm"');

    const rhythm = pageMarkup('rhythm');
    expect(rhythm).toContain('四分音符');
    expect(rhythm).toContain('附点四分音符');
    expect(rhythm).toContain('拍号与小节');

    const staff = pageMarkup('staff');
    expect(staff).toContain('固定高音谱表');
    expect(staff).toContain('音名与简谱数字');
    expect(staff).toContain('/labs/staff');
    expect(staff).not.toContain('href="/labs/reading"');
    expect(staff).toContain('data-reading-practice');
    expect(staff).toContain('五线谱视谱练习');

    const harmonica = pageMarkup('harmonica');
    expect(harmonica).toContain('12 孔半音阶口琴');
    expect(harmonica).toContain('第 5 孔');
    expect(harmonica).toContain('data-instrument="harmonica"');
    expect((harmonica.match(/class="harmonica-note"/g) ?? []).length).toBe(24);
    expect(harmonica).toContain('10 孔或 24 孔口琴');

    const xiao = pageMarkup('xiao');
    expect(xiao).toContain('八孔 G 调洞箫');
    expect(xiao).toContain('筒音作 5');
    expect(xiao).toContain('背面第 8 孔');
    expect(xiao).toContain('data-instrument="xiao"');
    expect(xiao).toContain('大 G 调低音笛（七孔）暂未收录');
  });

  it('每页有闯关入口与静态小测内容，首页包含闯关地图', () => {
    const hub = pageMarkup('');
    expect(hub).toContain('data-game-board');
    expect(hub).toContain('闯关地图');
    expect(hub).toContain('data-game-hud');
    for (const slug of ['basics', 'symbols', 'rhythm', 'staff', 'harmonica', 'xiao']) {
      const html = pageMarkup(slug);
      expect(html, slug).toContain(`data-quiz-mount="${slug}"`);
      expect(html, slug).toContain(`id="quiz-${slug}"`);
      expect(html, slug).toContain('闯关小测');
    }
  });
});
