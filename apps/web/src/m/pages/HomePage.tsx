import React, { useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BUILTIN_SCORES, getAllMScores } from '../catalog';
import { getMInstrument, M_CATEGORIES } from '../config';
import { resolveScorePrefs } from '../preferences';
import { useMStore } from '../store';
import { Button, EmptyState, Icon, IconButton, Input } from '../ui';
import { BrandLockup, SectionHeader, TopBar } from '../components/Chrome';
import { ScoreRow } from '../components/ScoreRow';

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const preferences = useMStore(state => state.preferences);
  const myScores = useMStore(state => state.myScores);
  const toggleFavorite = useMStore(state => state.toggleFavorite);
  const updatePreferences = useMStore(state => state.updatePreferences);
  const notify = useMStore(state => state.notify);
  const [filters, setFilters] = useSearchParams();
  const scrollRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const query = filters.get('q') ?? '';
  const category = M_CATEGORIES.find(item => item === filters.get('category')) ?? '全部';
  const normalizedQuery = query.trim().toLowerCase();
  const isBrowsingAll = !normalizedQuery && category === '全部';

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [normalizedQuery, category]);

  const updateFilter = (key: 'q' | 'category', value: string) => {
    setFilters(previous => {
      const next = new URLSearchParams(previous);
      if (!value || (key === 'category' && value === '全部')) next.delete(key);
      else next.set(key, value);
      return next;
    }, { replace: true });
  };

  const clearSearch = () => {
    updateFilter('q', '');
    searchRef.current?.focus();
  };
  const allScores = useMemo(() => getAllMScores(myScores), [myScores]);

  const resumeScore = allScores.find(score => score.id === preferences.recentIds[0])
    ?? BUILTIN_SCORES.find(score => score.title === '茉莉花')
    ?? allScores[0];
  const resumeProgress = resumeScore ? preferences.progress[resumeScore.id] : undefined;
  const resumePrefs = resumeScore && resumeScore.score
    ? resolveScorePrefs(preferences, resumeScore.id, resumeScore.score.measures.length) : null;
  const resumeInstrument = getMInstrument(resumePrefs?.instrumentId ?? preferences.instrumentId);
  const wasOpened = Boolean(resumeScore && preferences.recentIds.includes(resumeScore.id));
  const practiceLabel = resumeProgress ? '继续上次练习' : wasOpened ? '最近打开' : '推荐练习';
  const filtered = allScores.filter(score => {
    const categoryOk = category === '全部' || score.category === category;
    const searchOk = !normalizedQuery
      || score.title.toLowerCase().includes(normalizedQuery)
      || score.artist.toLowerCase().includes(normalizedQuery)
      || score.instruments.some(instrument => instrument.toLowerCase().includes(normalizedQuery));
    return categoryOk && searchOk;
  });

  const handleFavorite = (scoreId: string) => {
    const score = allScores.find(item => item.id === scoreId);
    const wasFavorite = preferences.favoriteIds.includes(scoreId);
    toggleFavorite(scoreId);
    notify(wasFavorite ? `已取消收藏《${score?.title ?? ''}》` : `已收藏《${score?.title ?? ''}》`);
  };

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

      <div className="m-search-area">
        <div className="m-search-box" role="search">
          <Icon name="search" />
          <Input
            ref={searchRef}
            type="search"
            value={query}
            onChange={event => updateFilter('q', event.currentTarget.value)}
            placeholder="搜索曲名、歌手或乐器"
            aria-label="搜索曲谱"
            enterKeyHint="search"
          />
          {query && <IconButton icon="close" label="清空搜索" size="sm" tone="muted" onClick={clearSearch} />}
        </div>
      </div>

      <section className="m-section m-category-section">
        <div className="m-chip-row" role="group" aria-label="曲谱分类">
          {M_CATEGORIES.map(item => (
            <Button
              key={item}
              variant="ghost"
              className={`m-chip ${category === item ? 'is-active' : ''}`}
              aria-pressed={category === item}
              onClick={() => updateFilter('category', item)}
            >
              {item}
            </Button>
          ))}
        </div>
      </section>

      <div className="m-page-scroll m-home-scroll" ref={scrollRef}>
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

        {isBrowsingAll && (
          <section className="m-section">
            <div className="m-quick-grid">
              <Button variant="ghost" className="m-quick-item" onClick={() => navigate('/tools/ocr')}>
                <span className="m-quick-icon"><Icon name="photo_camera" /></span>
                <span>图片识谱</span>
              </Button>
              <Button variant="ghost" className="m-quick-item" onClick={() => navigate('/practice')}>
                <span className="m-quick-icon"><Icon name="air" /></span>
                <span>乐器跟谱</span>
              </Button>
              <Button variant="ghost" className="m-quick-item" onClick={() => navigate('/tools/metronome')}>
                <span className="m-quick-icon"><Icon name="timer" /></span>
                <span>节拍器</span>
              </Button>
              <Button variant="ghost" className="m-quick-item" onClick={() => navigate('/tools/tuner')}>
                <span className="m-quick-icon"><Icon name="mic" /></span>
                <span>音准检测</span>
              </Button>
            </div>
          </section>
        )}

        <section className="m-section m-list-section">
          <SectionHeader
            title={normalizedQuery ? '搜索结果' : category === '全部' ? '精选曲谱' : category}
            subtitle={`${filtered.length} 首`}
          />
          {filtered.length > 0 ? (
            <div className="m-score-list">
              {filtered.map(score => (
                <ScoreRow
                  key={score.id}
                  score={score}
                  favorite={preferences.favoriteIds.includes(score.id)}
                  onToggleFavorite={handleFavorite}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              icon="search_off"
              title={normalizedQuery ? '没有找到这首曲谱' : '这个分类还没有曲谱'}
              description={normalizedQuery ? '换个关键词，或拍照识谱、粘贴简谱源码，把这首歌加进谱夹。' : '看看其他分类，或者用图片 / 源码创建一首自己的谱。'}
              action={(
                <div className="m-empty-actions">
                  {normalizedQuery ? (
                    <Button variant="secondary" onClick={clearSearch}>清空搜索</Button>
                  ) : (
                    <Button variant="secondary" onClick={() => updateFilter('category', '全部')}>查看全部</Button>
                  )}
                  <Button variant="primary" onClick={() => navigate('/tools')}><Icon name="add" />创建曲谱</Button>
                </div>
              )}
            />
          )}
        </section>
      </div>
    </div>
  );
};
