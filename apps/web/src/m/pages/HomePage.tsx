import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BUILTIN_SCORES, getAllMScores } from '../catalog';
import { getMInstrument } from '../config';
import { resolveScorePrefs } from '../preferences';
import {
  shouldHideSearchOnPull,
  shouldHideSearchOnScroll,
  shouldRevealSearchOnPull,
} from '../searchReveal';
import { useMStore } from '../store';
import { Button, EmptyState, Icon, IconButton, Input } from '../ui';
import { BrandLockup, SectionHeader, TopBar } from '../components/Chrome';
import { MCommunityScores } from '../components/MCommunityScores';
import { ScoreRow } from '../components/ScoreRow';

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const preferences = useMStore(state => state.preferences);
  const myScores = useMStore(state => state.myScores);
  const updatePreferences = useMStore(state => state.updatePreferences);
  const [filters, setFilters] = useSearchParams();
  const scrollRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const isComposingRef = useRef(false);
  const touchStartYRef = useRef<number | null>(null);
  const wheelDeltaRef = useRef(0);
  const query = filters.get('q') ?? '';
  const hasQuery = query.trim().length > 0;
  const normalizedQuery = query.trim().toLowerCase();
  const [searchDraft, setSearchDraft] = useState(query);
  const [searchRevealed, setSearchRevealed] = useState(() => hasQuery);
  const isBrowsingAll = !normalizedQuery;

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [normalizedQuery]);

  useEffect(() => {
    if (!isComposingRef.current) setSearchDraft(query);
  }, [query]);

  useEffect(() => {
    if (hasQuery) setSearchRevealed(true);
  }, [hasQuery]);

  useEffect(() => {
    if (!searchRevealed && document.activeElement === searchRef.current) {
      searchRef.current?.blur();
    }
  }, [searchRevealed]);

  const updateQuery = (value: string) => {
    setFilters(previous => {
      const next = new URLSearchParams(previous);
      if (!value) next.delete('q');
      else next.set('q', value);
      return next;
    }, { replace: true });
  };

  const handleSearchChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.currentTarget.value;
    setSearchDraft(value);
    if (isComposingRef.current) return;
    updateQuery(value);
  };

  const handleCompositionStart = () => {
    isComposingRef.current = true;
  };

  const handleCompositionEnd = (event: React.CompositionEvent<HTMLInputElement>) => {
    isComposingRef.current = false;
    const value = event.currentTarget.value;
    setSearchDraft(value);
    updateQuery(value);
  };

  const clearSearch = () => {
    setSearchDraft('');
    updateQuery('');
    searchRef.current?.focus();
  };

  const handleScroll = () => {
    const scrollTop = scrollRef.current?.scrollTop ?? 0;
    if (shouldHideSearchOnScroll(scrollTop, hasQuery)) {
      setSearchRevealed(false);
      wheelDeltaRef.current = 0;
    }
  };

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    touchStartYRef.current = event.touches[0]?.clientY ?? null;
    wheelDeltaRef.current = 0;
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    const startY = touchStartYRef.current;
    if (!touch || startY === null) return;
    const deltaY = touch.clientY - startY;
    const atTop = (scrollRef.current?.scrollTop ?? 0) <= 0;
    if (!searchRevealed) {
      if (shouldRevealSearchOnPull(deltaY, atTop)) setSearchRevealed(true);
      return;
    }
    if (shouldHideSearchOnPull(deltaY, hasQuery)) setSearchRevealed(false);
  };

  const handleTouchEnd = () => {
    touchStartYRef.current = null;
  };

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if ((scrollRef.current?.scrollTop ?? 0) > 0) {
      wheelDeltaRef.current = 0;
      return;
    }
    if (event.deltaY === 0) {
      wheelDeltaRef.current = 0;
      return;
    }
    if (wheelDeltaRef.current !== 0 && Math.sign(wheelDeltaRef.current) !== Math.sign(event.deltaY)) {
      wheelDeltaRef.current = 0;
    }
    wheelDeltaRef.current += event.deltaY;
    const pullDelta = -wheelDeltaRef.current;
    if (shouldRevealSearchOnPull(pullDelta, true)) {
      setSearchRevealed(true);
      wheelDeltaRef.current = 0;
    } else if (shouldHideSearchOnPull(pullDelta, hasQuery)) {
      setSearchRevealed(false);
      wheelDeltaRef.current = 0;
    }
  };

  const allScores = useMemo(() => getAllMScores(myScores), [myScores]);

  const resumeScore = allScores.find(score => score.id === preferences.recentIds[0])
    ?? BUILTIN_SCORES.find(score => score.title === '茉莉花')
    ?? allScores[0];
  const resumeProgress = resumeScore ? preferences.progress[resumeScore.id] : undefined;
  const resumePrefs = resumeScore && resumeScore.score
    ? resolveScorePrefs(preferences, resumeScore.id, resumeScore.score.measures.length) : null;
  const resumeInstrumentId = resumePrefs?.instrumentId ?? preferences.instrumentId;
  const resumeInstrument = getMInstrument(
    resumeInstrumentId,
    resumeInstrumentId === preferences.instrumentId ? preferences.instrumentKey : undefined,
  );
  const wasOpened = Boolean(resumeScore && preferences.recentIds.includes(resumeScore.id));
  const practiceLabel = resumeProgress ? '继续上次练习' : wasOpened ? '最近打开' : '推荐练习';
  const filtered = allScores.filter(score => {
    if (!normalizedQuery) return true;
    return score.title.toLowerCase().includes(normalizedQuery)
      || score.artist.toLowerCase().includes(normalizedQuery)
      || score.instruments.some(instrument => instrument.toLowerCase().includes(normalizedQuery));
  });

  return (
    <div className="m-page m-page--home">
      <TopBar>
        <BrandLockup />
        <div className="m-top-actions">
          <IconButton
            icon={preferences.darkMode ? 'light_mode' : 'dark_mode'}
            label={preferences.darkMode ? '切换到浅色模式' : '切换到夜间模式'}
            tone="muted"
            onClick={() => updatePreferences({ darkMode: !preferences.darkMode })}
          />
        </div>
      </TopBar>

      <div
        className={`m-search-area${searchRevealed ? ' is-open' : ''}`}
        aria-hidden={!searchRevealed}
      >
        <div className="m-search-area-inner" role="search">
          <div className="m-search-box">
            <Icon name="search" />
            <Input
              ref={searchRef}
              type="search"
              value={searchDraft}
              tabIndex={searchRevealed ? undefined : -1}
              onChange={handleSearchChange}
              onCompositionStart={handleCompositionStart}
              onCompositionEnd={handleCompositionEnd}
              placeholder="搜索曲名、歌手或乐器"
              aria-label="搜索曲谱"
              enterKeyHint="search"
            />
            {query && (
              <IconButton
                icon="close"
                label="清空搜索"
                size="sm"
                tone="muted"
                tabIndex={searchRevealed ? undefined : -1}
                onClick={clearSearch}
              />
            )}
          </div>
        </div>
      </div>

      <div
        className="m-page-scroll m-home-scroll"
        ref={scrollRef}
        onScroll={handleScroll}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onWheel={handleWheel}
      >
        {isBrowsingAll && resumeScore && resumePrefs && (
          <section className="m-section">
            <Link to={`/score/${resumeScore.id}?mode=practice`} className="m-resume-card">
              <div className="m-resume-top">
                <div>
                  <span className="m-resume-kicker">{practiceLabel}</span>
                  <h2 className="m-resume-title">{resumeScore.title}</h2>
                  <p className="m-resume-meta">
                    {resumeInstrument.short} · {resumePrefs.speed}x · 第 {resumeProgress?.measure ?? 1} 小节
                  </p>
                </div>
                <span className="m-resume-cta">
                  <Icon name="play_arrow" filled />{resumeProgress ? '继续练习' : '开始练习'}
                </span>
              </div>
              {resumeProgress && (
                <div className="m-resume-progress">
                  <div className="m-resume-bar"><span style={{ width: `${resumeProgress.progressPct}%` }} /></div>
                  <span>上次进度 {resumeProgress.progressPct}%</span>
                </div>
              )}
            </Link>
          </section>
        )}

        <section className="m-section m-list-section">
          <SectionHeader
            title={normalizedQuery ? '搜索结果' : '精选曲谱'}
            subtitle={`${filtered.length} 首`}
          />
          {filtered.length > 0 ? (
            <div className="m-score-list">
              {filtered.map(score => (
                <ScoreRow key={score.id} score={score} />
              ))}
            </div>
          ) : (
            <EmptyState
              icon="search_off"
              title={normalizedQuery ? '没有找到这首曲谱' : '还没有曲谱'}
              description={normalizedQuery
                ? '换个关键词，或拍照识谱、粘贴简谱源码，把这首歌加进谱夹。'
                : '拍照识谱、粘贴简谱源码，创建一首自己的谱。'}
              action={(
                <div className="m-empty-actions">
                  {normalizedQuery && (
                    <Button variant="secondary" onClick={clearSearch}>清空搜索</Button>
                  )}
                  <Button variant="primary" onClick={() => navigate('/tools')}><Icon name="add" />创建曲谱</Button>
                </div>
              )}
            />
          )}
        </section>
        {isBrowsingAll && <MCommunityScores />}
      </div>
    </div>
  );
};
