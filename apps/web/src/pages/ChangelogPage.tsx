import { Accordion, AccordionItem } from '../components/ui/Accordion';
import BackToTop from '../components/ui/BackToTop';
import { Button } from '../components/ui/shadcn';
import React from 'react';
import { Link } from 'react-router-dom';
import TopBar from '../components/Layout/TopBar';
import changelogSource from '../../../../CHANGELOG.md?raw';
import {
  CHANGELOG_SHARE_COPY_RESET_MS,
  changelogShareCopy,
  type ChangelogCopyState,
} from '../changelogShareConfig';
import {
  copyReleaseShareText,
  parseChangelog,
  parseInline,
  type ChangelogEntry,
  type ChangelogInline,
  type ChangelogRelease,
  type ClipboardWriter,
} from '../utils/changelog';

const RELEASES = parseChangelog(changelogSource);
const OPEN_RELEASE_COUNT = 3;

const GROUP_DOTS: Readonly<Record<string, string>> = {
  新增: 'bg-[var(--hh-success-text)]',
  变更: 'bg-brand',
  修复: 'bg-[var(--hh-warning-text)]',
  移除: 'bg-danger-strong',
  技术: 'bg-divider',
  测试: 'bg-divider',
};

const InlineText: React.FC<{ readonly text: string }> = ({ text }) => (
  <>
    {parseInline(text).map((segment: ChangelogInline, index: number) => {
      switch (segment.type) {
        case 'strong':
          return <strong key={index} className="font-semibold text-ink">{segment.text}</strong>;
        case 'code':
          return <code key={index} className="rounded bg-control px-1 py-0.5 font-mono text-[0.92em] text-ink">{segment.text}</code>;
        case 'link':
          return (
            <a key={index} href={segment.href} target="_blank" rel="noopener noreferrer"
              className="text-link underline decoration-link/30 underline-offset-2 hover:text-ink">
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
  <ul className="space-y-2 leading-7 text-secondary">
    {entries.map((entry, index) => (
      <li key={index} className="relative pl-4">
        <span aria-hidden="true" className="absolute left-0 top-[0.72em] h-1 w-1 rounded-full bg-divider" />
        <InlineText text={entry.text} />
        {entry.children.length > 0 && (
          <ul className="mt-1 space-y-1 border-l border-divider pl-4 text-xs leading-6 text-secondary">
            {entry.children.map((child, childIndex) => (
              <li key={childIndex}><InlineText text={child} /></li>
            ))}
          </ul>
        )}
      </li>
    ))}
  </ul>
);

function readClipboard(): ClipboardWriter | null {
  try {
    return typeof navigator === 'undefined' ? null : navigator.clipboard ?? null;
  } catch {
    return null;
  }
}

const ReleaseCopyButton: React.FC<{ readonly release: ChangelogRelease }> = ({ release }) => {
  const [copyState, setCopyState] = React.useState<ChangelogCopyState>('idle');
  const [copying, setCopying] = React.useState(false);
  const resetTimerRef = React.useRef<ReturnType<typeof setTimeout>>();
  const copyJobRef = React.useRef(0);

  React.useEffect(() => () => {
    copyJobRef.current += 1;
    clearTimeout(resetTimerRef.current);
  }, []);

  const handleCopyClick = React.useCallback(() => {
    setCopying(true);
    const job = ++copyJobRef.current;
    clearTimeout(resetTimerRef.current);
    void copyReleaseShareText(release, readClipboard()).then((copied) => {
      if (job !== copyJobRef.current) return;
      setCopying(false);
      setCopyState(copied ? 'copied' : 'error');
      resetTimerRef.current = setTimeout(() => {
        if (job === copyJobRef.current) setCopyState('idle');
      }, CHANGELOG_SHARE_COPY_RESET_MS);
    });
  }, [release]);

  const label = changelogShareCopy.labels[copyState];
  const toneClass = copyState === 'copied'
    ? 'border-success/40 text-success'
    : copyState === 'error'
      ? 'border-error/40 text-error'
      : 'text-secondary hover:border-link/40 hover:text-link';

  return (
    <Button variant="unstyled"
      type="button"
      disabled={copying}
      aria-busy={copying}
      onClick={handleCopyClick}
      aria-label={changelogShareCopy.ariaLabel(release.version, label)}
      title={changelogShareCopy.tooltip(release.version)}
      className={`absolute right-10 grid size-8 max-md:size-10 sm:right-11 enabled:active:bg-selection-hover shrink-0 place-items-center rounded-md border border-divider bg-paper transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${toneClass}`}
    >
      {copyState === 'copied' ? (
        <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>
      ) : copyState === 'error' ? (
        <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></svg>
      ) : (
        <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
      )}
      <span className="sr-only" aria-live="polite">{label}</span>
    </Button>
  );
};

const ChangelogPage: React.FC = () => {
  const mainRef = React.useRef<HTMLElement>(null);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const latestVersion = RELEASES[0]?.version;

  return (
    <div className="hh-panel-enter fixed inset-0 flex flex-col overflow-clip bg-canvas text-ink">
      <TopBar warm backTo="/help" backLabel="使用帮助" subtitle={<span className="hidden text-sm text-secondary sm:inline">/ 更新日志</span>} />
      <main ref={mainRef} className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
        <div className="mx-auto w-full max-w-3xl ui-reading py-8 md:py-12">
          <header className="border-b border-divider pb-7 sm:pb-9">
            <p className="mb-3 text-xs font-medium tracking-widest text-link">CHANGELOG / 更新日志</p>
            <h1 ref={headingRef} tabIndex={-1} className="ui-page-title">每一次，改了什么。</h1>
            <p className="mt-4 max-w-xl leading-7 text-secondary">按版本从新到旧排列。最新 {OPEN_RELEASE_COUNT} 个版本默认展开，点击版本标题可以展开更早的记录。</p>
            <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-secondary">
              {latestVersion && <span>当前版本 <span className="font-mono text-ink">v{latestVersion}</span></span>}
              <span aria-hidden="true">·</span>
              <span>共 {RELEASES.length} 个版本记录</span>
            </p>
          </header>

          {RELEASES.length === 0 ? (
            <p className="mt-8 text-sm text-secondary">暂时没有可显示的更新记录。</p>
          ) : (
            <Accordion type="multiple" className="mt-6 space-y-3 sm:mt-8"
              defaultValue={RELEASES.slice(0, OPEN_RELEASE_COUNT).map((release, index) => `${release.version}-${index}`)}>
              {RELEASES.map((release, index) => (
                <AccordionItem
                  key={`${release.version}-${index}`}
                  value={`${release.version}-${index}`}
                  className="overflow-clip rounded-xl border border-divider bg-score-paper transition-colors data-[state=open]:border-link/30"
                  triggerClassName="gap-14 px-4 py-4 transition-colors hover:bg-control sm:px-5"
                  action={<ReleaseCopyButton release={release} />}
                  title={
                    <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-lg font-semibold">v{release.version}</span>
                      {release.date && <time dateTime={release.date} className="font-mono text-xs text-secondary">{release.date}</time>}
                      {index === 0 && <span className="rounded-full bg-link-soft px-2 py-0.5 text-xs font-medium text-link">最新</span>}
                    </span>
                  }
                >
                  <div className="border-t border-divider px-4 pb-5 pt-4 [overflow-wrap:anywhere] sm:px-5">
                    {release.groups.map((group, groupIndex) => (
                      <section key={`${group.title}-${groupIndex}`} className="mt-5 first:mt-0">
                        <h2 className="mb-2 flex items-center gap-2 text-xs font-semibold text-secondary">
                          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${GROUP_DOTS[group.title] ?? 'bg-divider'}`} />
                          {group.title}
                        </h2>
                        <EntryList entries={group.entries} />
                      </section>
                    ))}
                  </div>
                </AccordionItem>
              ))}
            </Accordion>
          )}

          <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-5 text-xs leading-6 text-secondary">
            <span>内容来自仓库中的 CHANGELOG.md，随每次发布更新。</span>
            <Link to="/help" className="font-medium text-link hover:underline">← 返回使用帮助</Link>
          </footer>
        </div>
      </main>
      <BackToTop scrollRef={mainRef} focusRef={headingRef} />
    </div>
  );
};

export default ChangelogPage;
