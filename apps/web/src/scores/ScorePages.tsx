import React from 'react';
import type { ResolvedScoreEntry, PublicScoreCategory, PublicScoreCatalog, PublicScoreTopic } from './catalog';
import { ScorePreview } from './ScorePreview';

export interface BreadcrumbItem {
  readonly name: string;
  readonly href: string;
}

const SCORE_NAV_ITEMS = [
  { href: '/scores/', label: '公共曲谱' },
  { href: '/classroom/', label: '简谱教室' },
  { href: '/help', label: '使用帮助' },
  { href: '/score', label: '打开编辑器' },
] as const;

export const ScoreLayout: React.FC<{
  readonly children: React.ReactNode;
}> = ({ children }) => (
  <div className="score-site">
    <header className="score-header">
      <a className="score-brand" href="/scores/">
        <span className="score-brand-mark" aria-hidden="true">谱</span>
        <span className="score-brand-text">哈哈简谱<small>公共曲谱</small></span>
      </a>
      <nav className="score-nav" aria-label="公共曲谱导航">
        {SCORE_NAV_ITEMS.map(item => (
          <a key={item.href} href={item.href}>{item.label}</a>
        ))}
      </nav>
    </header>

    <main className="score-main">{children}</main>

    <footer className="score-footer">
      <p>公共曲谱可在线阅读、复制数字简谱文本；需要播放、移调或编辑时，在哈哈简谱编辑器中打开。</p>
      <nav aria-label="页脚链接">
        <a href="/scores/">公共曲谱目录</a>
        <a href="/classroom/">简谱教室</a>
        <a href="/score">打开编辑器</a>
        <a href="/">哈哈简谱首页</a>
      </nav>
    </footer>
  </div>
);

export const ScoreBreadcrumbs: React.FC<{ readonly items: readonly BreadcrumbItem[] }> = ({ items }) => (
  <nav className="score-breadcrumb" aria-label="面包屑">
    <ol>
      {items.map((item, index) => {
        const current = index === items.length - 1;
        return (
          <li key={`${item.href}-${item.name}`}>
            {current
              ? <span aria-current="page">{item.name}</span>
              : <a href={item.href}>{item.name}</a>}
          </li>
        );
      })}
    </ol>
  </nav>
);

const ScoreMetaChips: React.FC<{ readonly entry: ResolvedScoreEntry }> = ({ entry }) => {
  const { metadata, secondaryVoice } = entry.score;
  return (
    <ul className="score-chips" aria-label="谱面信息">
      <li>1={metadata.key}</li>
      <li>{metadata.timeSignature.beats}/{metadata.timeSignature.beatValue} 拍</li>
      <li>♩={metadata.tempo}</li>
      <li>难度：{entry.difficulty}</li>
      {secondaryVoice && <li>双声部</li>}
    </ul>
  );
};

const ScoreCard: React.FC<{ readonly entry: ResolvedScoreEntry }> = ({ entry }) => (
  <article className="score-card">
    <div className="score-card-head">
      <span className="score-card-kicker">{entry.categoryName}</span>
      <span className="score-card-difficulty">{entry.difficulty}</span>
    </div>
    <h3><a href={entry.path}>{entry.title}简谱</a></h3>
    <p>{entry.summary}</p>
    <ScoreMetaChips entry={entry} />
    <p className="score-card-instruments">适用乐器：{entry.instruments.join('、')}</p>
    <a className="score-card-link" href={entry.path}>查看谱面与练习建议 →</a>
  </article>
);

const RelatedScoreCard: React.FC<{ readonly entry: ResolvedScoreEntry }> = ({ entry }) => (
  <article className="score-related-card">
    <h3><a href={entry.path}>{entry.title}简谱</a></h3>
    <p>{entry.summary}</p>
    <ScoreMetaChips entry={entry} />
  </article>
);

export const ScoreDirectoryPage: React.FC<{
  readonly catalog: PublicScoreCatalog;
  readonly breadcrumbs: readonly BreadcrumbItem[];
}> = ({ catalog, breadcrumbs }) => (
  <ScoreLayout>
    <header className="score-page-header">
      <ScoreBreadcrumbs items={breadcrumbs} />
      <p className="score-eyebrow">公共曲谱库</p>
      <h1>公共曲谱</h1>
      <p className="score-lead">按分类或主题查找儿歌、入门旋律与简谱写法示例。每首曲谱都有可直接阅读的静态谱面、数字简谱文本和练习建议；需要播放或编辑时，再打开原编辑器。</p>
    </header>

    <section className="score-section" aria-labelledby="score-categories-title">
      <h2 id="score-categories-title">按分类浏览</h2>
      <div className="score-category-grid">
        {catalog.categories.map(category => (
          <article className="score-category-card" key={category.id}>
            <h3><a href={category.path}>{category.name}</a></h3>
            <p>{category.description}</p>
            <p className="score-category-count">已收录 {category.entries.length} 首</p>
            <ul className="score-mini-links">
              {category.entries.map(entry => (
                <li key={entry.slug}><a href={entry.path}>{entry.title}</a></li>
              ))}
            </ul>
            <a className="score-card-link" href={category.path}>查看分类全部曲目 →</a>
          </article>
        ))}
      </div>
    </section>

    {catalog.topics.length > 0 && (
      <section className="score-section" aria-labelledby="score-topics-title">
        <h2 id="score-topics-title">按主题浏览</h2>
        <div className="score-topic-grid">
          {catalog.topics.map(topic => (
            <article className="score-topic-card" key={topic.slug}>
              <h3><a href={topic.path}>{topic.name}</a></h3>
              <p>{topic.description}</p>
              <p className="score-category-count">{topic.entries.length} 首曲目</p>
            </article>
          ))}
        </div>
      </section>
    )}

    <section className="score-section" aria-labelledby="score-all-title">
      <h2 id="score-all-title">全部曲目</h2>
      <div className="score-card-grid">
        {catalog.entries.map(entry => <ScoreCard key={entry.slug} entry={entry} />)}
      </div>
    </section>

    <section className="score-section" aria-labelledby="score-learn-title">
      <h2 id="score-learn-title">还不熟悉简谱？</h2>
      <p>先到<a href="/classroom/basics/">零基础学简谱</a>认识数字、音区和时值，再到<a href="/classroom/symbols/">简谱符号大全</a>查写法，或者直接<a href="/score">打开在线简谱编辑器</a>试写一段。</p>
    </section>
  </ScoreLayout>
);

const ScoreCollectionPage: React.FC<{
  readonly kind: '分类' | '主题';
  readonly name: string;
  readonly description: string;
  readonly entries: readonly ResolvedScoreEntry[];
  readonly breadcrumbs: readonly BreadcrumbItem[];
  readonly backLabel?: string;
}> = ({ kind, name, description, entries, breadcrumbs, backLabel }) => (
  <ScoreLayout>
    <header className="score-page-header">
      <ScoreBreadcrumbs items={breadcrumbs} />
      <p className="score-eyebrow">曲谱{kind}</p>
      <h1>{name}</h1>
      <p className="score-lead">{description}</p>
      <p className="score-collection-count">共收录 {entries.length} 首曲谱</p>
    </header>

    <section className="score-section" aria-labelledby="score-collection-list">
      <h2 id="score-collection-list">曲目列表</h2>
      <div className="score-card-grid">
        {entries.map(entry => <ScoreCard key={entry.slug} entry={entry} />)}
      </div>
      <p className="score-back-link"><a href="/scores/">{backLabel ?? '返回公共曲谱目录'}</a></p>
    </section>
  </ScoreLayout>
);

export const ScoreCategoryPage: React.FC<{
  readonly category: PublicScoreCategory;
  readonly breadcrumbs: readonly BreadcrumbItem[];
}> = ({ category, breadcrumbs }) => (
  <ScoreCollectionPage
    kind="分类"
    name={category.name}
    description={category.description}
    entries={category.entries}
    breadcrumbs={breadcrumbs}
  />
);

export const ScoreTopicPage: React.FC<{
  readonly topic: PublicScoreTopic;
  readonly breadcrumbs: readonly BreadcrumbItem[];
}> = ({ topic, breadcrumbs }) => (
  <ScoreCollectionPage
    kind="主题"
    name={topic.name}
    description={topic.description}
    entries={topic.entries}
    breadcrumbs={breadcrumbs}
  />
);

function scoreCreditRows(entry: ResolvedScoreEntry): readonly { readonly label: string; readonly value: string }[] {
  const rows: { label: string; value: string }[] = [];
  if (entry.credit.composer) rows.push({ label: '作曲', value: entry.credit.composer });
  if (entry.credit.lyricist) rows.push({ label: '作词', value: entry.credit.lyricist });
  if (entry.credit.source) rows.push({ label: '来源', value: entry.credit.source });
  rows.push({ label: '展示依据', value: entry.credit.rights === 'public-domain' ? '公版作品' : '应用原创示例' });
  return rows;
}

function classroomLinksFor(entry: ResolvedScoreEntry): readonly { readonly href: string; readonly label: string }[] {
  const links = [
    { href: '/classroom/basics/', label: '零基础学简谱' },
    { href: '/classroom/rhythm/', label: '音符时值与节拍' },
    { href: '/classroom/symbols/', label: '简谱符号大全' },
  ];
  if (entry.instruments.includes('口琴')) links.push({ href: '/classroom/harmonica/', label: '口琴教室' });
  if (entry.instruments.includes('洞箫')) links.push({ href: '/classroom/xiao/', label: '洞箫教室' });
  return links;
}

export const ScoreDetailPage: React.FC<{
  readonly entry: ResolvedScoreEntry;
  readonly breadcrumbs: readonly BreadcrumbItem[];
}> = ({ entry, breadcrumbs }) => {
  const { score, template } = entry;
  const creditRows = scoreCreditRows(entry);
  const classroomLinks = classroomLinksFor(entry);
  return (
    <ScoreLayout>
      <article className="score-detail">
        <header className="score-page-header score-detail-header">
          <ScoreBreadcrumbs items={breadcrumbs} />
          <p className="score-eyebrow">{entry.categoryName} · {entry.difficulty}</p>
          <h1>{entry.title}简谱</h1>
          <p className="score-lead">{entry.summary}</p>
          <ScoreMetaChips entry={entry} />
          <div className="score-actions">
            <a className="score-primary-action" href={entry.editorPath}>在编辑器中打开《{entry.title}》播放或编辑</a>
            <a className="score-secondary-link" href={entry.categoryPath}>查看{entry.categoryName}全部曲目</a>
          </div>
        </header>

        <section className="score-section" aria-labelledby="score-preview-title">
          <div className="score-section-head">
            <h2 id="score-preview-title">简谱谱面</h2>
            <p>下方 SVG 谱面与<span>数字简谱文本</span>取自同一份内置谱源，保留小节、时值、八度与声部关系。</p>
          </div>
          <figure className="score-paper">
            <div className="score-paper-scroll" tabIndex={0} aria-label={`${entry.title}简谱谱面，可左右滚动查看`}>
              <ScorePreview
                score={score}
                ariaLabel={`${entry.title}简谱完整谱面`}
                width={760}
                noteFontSize={20}
                measuresPerLine={4}
              />
            </div>
            <figcaption>谱面由 Core 布局在构建时生成，与编辑器使用同一套音符组件。</figcaption>
          </figure>
        </section>

        <section className="score-section" aria-labelledby="score-text-title">
          <div className="score-section-head">
            <h2 id="score-text-title">数字简谱文本</h2>
            <p>可直接选择复制；<code>Q</code> 是旋律行，<code>C</code> 是歌词行，<code>---</code> 包住的是元信息。</p>
          </div>
          <pre className="score-source" tabIndex={0} aria-label={`${entry.title}数字简谱文本`}><code>{template.source}</code></pre>
        </section>

        <div className="score-info-grid">
          <section className="score-info-card" aria-labelledby="score-meta-title">
            <h2 id="score-meta-title">谱面信息</h2>
            <dl className="score-facts">
              <div><dt>调号</dt><dd>1={score.metadata.key}</dd></div>
              <div><dt>拍号</dt><dd>{score.metadata.timeSignature.beats}/{score.metadata.timeSignature.beatValue}</dd></div>
              <div><dt>本版速度</dt><dd>♩={score.metadata.tempo}</dd></div>
              <div><dt>声部</dt><dd>{score.secondaryVoice ? '上下双声部' : '单声部'}</dd></div>
              <div><dt>小节数</dt><dd>{score.measures.length} 小节</dd></div>
            </dl>
          </section>

          <section className="score-info-card" aria-labelledby="score-credit-title">
            <h2 id="score-credit-title">词曲与来源</h2>
            <dl className="score-facts">
              {creditRows.map(row => (
                <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>
              ))}
            </dl>
            <p className="score-verification"><strong>来源核对：</strong>{entry.credit.verification}</p>
          </section>

          <section className="score-info-card" aria-labelledby="score-level-title">
            <h2 id="score-level-title">难度与适用乐器</h2>
            <p><strong>难度：{entry.difficulty}</strong></p>
            <p>{entry.difficultyReason}</p>
            <ul className="score-chips" aria-label="适用乐器">
              {entry.instruments.map(instrument => <li key={instrument}>{instrument}</li>)}
            </ul>
          </section>

          <section className="score-info-card" aria-labelledby="score-practice-title">
            <h2 id="score-practice-title">练习建议</h2>
            <ol className="score-tips">
              {entry.practiceTips.map(tip => <li key={tip}>{tip}</li>)}
            </ol>
          </section>
        </div>

        <section className="score-section" aria-labelledby="score-taxonomy-title">
          <h2 id="score-taxonomy-title">所属分类与主题</h2>
          <ul className="score-link-list">
            <li>分类：<a href={entry.categoryPath}>{entry.categoryName}</a></li>
            {entry.resolvedTopics.map(topic => (
              <li key={topic.slug}>主题：<a href={topic.path}>{topic.name}</a></li>
            ))}
            <li>目录：<a href="/scores/">公共曲谱目录</a></li>
          </ul>
        </section>

        {entry.related.length > 0 && (
          <section className="score-section" aria-labelledby="score-related-title">
            <h2 id="score-related-title">相关曲目</h2>
            <div className="score-related-grid">
              {entry.related.map(related => <RelatedScoreCard key={related.slug} entry={related} />)}
            </div>
          </section>
        )}

        <section className="score-section" aria-labelledby="score-classroom-title">
          <h2 id="score-classroom-title">相关教室</h2>
          <ul className="score-link-list">
            {classroomLinks.map(link => (
              <li key={link.href}><a href={link.href}>{link.label}</a></li>
            ))}
          </ul>
        </section>
      </article>
    </ScoreLayout>
  );
};
