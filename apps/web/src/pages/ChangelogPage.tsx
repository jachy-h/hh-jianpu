import React from 'react';
import { Link } from 'react-router-dom';
import TopBar from '../components/Layout/TopBar';
import changelogSource from '../../../../CHANGELOG.md?raw';
import { parseChangelog, parseInline, type ChangelogEntry, type ChangelogInline } from '../utils/changelog';

const RELEASES = parseChangelog(changelogSource);
const OPEN_RELEASE_COUNT = 3;

const GROUP_DOTS: Readonly<Record<string, string>> = {
  新增: 'bg-emerald-500',
  变更: 'bg-blue-500',
  修复: 'bg-amber-500',
  移除: 'bg-rose-500',
  技术: 'bg-stone-400',
  测试: 'bg-stone-400',
};

const InlineText: React.FC<{ readonly text: string }> = ({ text }) => (
  <>
    {parseInline(text).map((segment: ChangelogInline, index: number) => {
      switch (segment.type) {
        case 'strong':
          return <strong key={index} className="font-semibold text-ink">{segment.text}</strong>;
        case 'code':
          return <code key={index} className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[0.92em] text-ink">{segment.text}</code>;
        case 'link':
          return (
            <a key={index} href={segment.href} target="_blank" rel="noopener noreferrer"
              className="text-blue-700 underline decoration-blue-300 underline-offset-2 hover:text-blue-800">
              {segment.text}
            </a>
          );
        default:
          return <React.Fragment key={index}>{segment.text}</React.Fragment>;
      }
    })}
  </>
);

const EntryList: React.FC<{ readonly entries: readonly ChangelogEntry[] }> = ({ entries }) => (
  <ul className="space-y-2 text-sm leading-7 text-stone-600">
    {entries.map((entry, index) => (
      <li key={index} className="relative pl-4">
        <span aria-hidden="true" className="absolute left-0 top-[0.72em] h-1 w-1 rounded-full bg-stone-300" />
        <InlineText text={entry.text} />
        {entry.children.length > 0 && (
          <ul className="mt-1 space-y-1 border-l border-stone-200 pl-4 text-xs leading-6 text-stone-500">
            {entry.children.map((child, childIndex) => (
              <li key={childIndex}><InlineText text={child} /></li>
            ))}
          </ul>
        )}
      </li>
    ))}
  </ul>
);

const ChangelogPage: React.FC = () => {
  const latestVersion = RELEASES[0]?.version;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-paper text-ink">
      <TopBar backTo="/help" backLabel="使用帮助" subtitle={<span className="hidden text-sm text-stone-500 sm:inline">/ 更新日志</span>} />
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-3xl px-5 py-8 sm:px-10 sm:py-12">
          <header className="border-b border-barline pb-7 sm:pb-9">
            <p className="mb-3 text-xs font-medium tracking-widest text-blue-700">CHANGELOG / 更新日志</p>
            <h1 className="font-serif text-3xl font-semibold leading-tight sm:text-4xl">每一次，改了什么。</h1>
            <p className="mt-4 max-w-xl text-sm leading-7 text-stone-600">按版本从新到旧排列。最新 {OPEN_RELEASE_COUNT} 个版本默认展开，点击版本标题可以展开更早的记录。</p>
            <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500">
              {latestVersion && <span>当前版本 <span className="font-mono text-ink">v{latestVersion}</span></span>}
              <span aria-hidden="true">·</span>
              <span>共 {RELEASES.length} 个版本记录</span>
            </p>
          </header>

          {RELEASES.length === 0 ? (
            <p className="mt-8 text-sm text-stone-500">暂时没有可显示的更新记录。</p>
          ) : (
            <div className="mt-6 space-y-3 sm:mt-8">
              {RELEASES.map((release, index) => (
                <details key={`${release.version}-${index}`} open={index < OPEN_RELEASE_COUNT}
                  className="group overflow-hidden rounded-xl border border-barline bg-white transition-colors open:border-stone-300">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-4 transition-colors hover:bg-stone-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-highlight sm:px-5 [&::-webkit-details-marker]:hidden">
                    <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-serif text-lg font-semibold">v{release.version}</span>
                      {release.date && <time dateTime={release.date} className="font-mono text-[11px] text-stone-500">{release.date}</time>}
                      {index === 0 && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">最新</span>}
                    </span>
                    <svg aria-hidden="true" className="h-4 w-4 shrink-0 text-stone-400 transition-transform group-open:rotate-180" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m5 7 5 5 5-5" /></svg>
                  </summary>
                  <div className="border-t border-barline px-4 pb-5 pt-4 sm:px-5">
                    {release.groups.map((group, groupIndex) => (
                      <section key={`${group.title}-${groupIndex}`} className="mt-5 first:mt-0">
                        <h2 className="mb-2 flex items-center gap-2 text-xs font-semibold text-stone-500">
                          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${GROUP_DOTS[group.title] ?? 'bg-stone-400'}`} />
                          {group.title}
                        </h2>
                        <EntryList entries={group.entries} />
                      </section>
                    ))}
                  </div>
                </details>
              ))}
            </div>
          )}

          <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-barline pt-5 text-xs leading-6 text-stone-500">
            <span>内容来自仓库中的 CHANGELOG.md，随每次发布更新。</span>
            <Link to="/help" className="font-medium text-blue-700 hover:underline">← 返回使用帮助</Link>
          </footer>
        </div>
      </main>
    </div>
  );
};

export default ChangelogPage;
