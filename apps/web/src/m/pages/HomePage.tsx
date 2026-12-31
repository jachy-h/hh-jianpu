import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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
  const setGlobalSheet = useMStore(state => state.setGlobalSheet);
  const notify = useMStore(state => state.notify);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('全部');
  const allScores = useMemo(() => getAllMScores(myScores), [myScores]);

  const resumeScore = allScores.find(score => score.id === preferences.recentIds[0])
    ?? BUILTIN_SCORES.find(score => score.title === '茉莉花')
    ?? allScores[0];
  const resumeProgress = resumeScore ? preferences.progress[resumeScore.id] : undefined;
  const resumePrefs = resumeScore && resumeScore.score
    ? resolveScorePrefs(preferences, resumeScore.id, resumeScore.score.measures.length) : null;
  const resumeInstrument = getMInstrument(resumePrefs?.instrumentId ?? preferences.instrumentId);
  const hasResume = Boolean(resumeProgress || (resumeScore && preferences.recentIds.includes(resumeScore.id)));
  const normalizedQuery = query.trim().toLowerCase();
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
          <IconButton icon="photo_camera" label="图片识谱" tone="muted" onClick={() => setGlobalSheet('ocr')} />
        </div>
      </TopBar>

      <div className="m-search-area">
        <label className="m-search-box">
          <Icon name="search" />
          <Input
            type="search"
            value={query}
            onChange={event => setQuery(event.currentTarget.value)}
            placeholder="搜索歌曲、歌手、乐器（如 洞箫 / 茉莉花）"
            aria-label="搜索曲谱"
            enterKeyHint="search"
          />
          {query && <IconButton icon="close" label="清空搜索" size="sm" tone="muted" onClick={() => setQuery('')} />}
        </label>
      </div>

      <div className="m-page-scroll m-home-scroll">
        {!normalizedQuery && resumeScore && resumePrefs && (
          <section className="m-section">
            <Link to={`/score/${resumeScore.id}?mode=practice`} className="m-resume-card">
              <div className="m-resume-top">
                <div>
                  <span className="m-resume-kicker"><Icon name="play_circle" filled />{hasResume ? '继续上次练习' : '从推荐曲开始'}</span>
                  <h1 className="m-resume-title">{resumeScore.title}</h1>
                  <p className="m-resume-meta">
                    {resumeInstrument.short} · {resumePrefs.speed}x · 第 {resumeProgress?.measure ?? resumePrefs.loopStart + 1} 小节
                  </p>
                </div>
                <span className="m-resume-cta">
                  <Icon name="play_arrow" filled />{hasResume ? '继续' : '开始'}
                </span>
              </div>
              <div className="m-resume-progress">
                <div className="m-resume-bar"><span style={{ width: `${resumeProgress?.progressPct ?? 0}%` }} /></div>
                <span>{resumeProgress?.progressPct ?? 0}%</span>
              </div>
            </Link>
          </section>
        )}

        {!normalizedQuery && (
          <section className="m-section">
            <div className="m-quick-grid">
              <Button variant="ghost" className="m-quick-item" onClick={() => setGlobalSheet('ocr')}>
                <span className="m-quick-icon is-blue"><Icon name="photo_camera" /></span>
                <span>图片识谱</span>
              </Button>
              <Button variant="ghost" className="m-quick-item" onClick={() => navigate('/practice')}>
                <span className="m-quick-icon is-yellow"><Icon name="air" /></span>
                <span>乐器跟谱</span>
              </Button>
              <Button variant="ghost" className="m-quick-item" onClick={() => setGlobalSheet('metronome')}>
                <span className="m-quick-icon is-green"><Icon name="timer" /></span>
                <span>节拍器</span>
              </Button>
              <Button variant="ghost" className="m-quick-item" onClick={() => setGlobalSheet('tuner')}>
                <span className="m-quick-icon is-red"><Icon name="mic" /></span>
                <span>音准检测</span>
              </Button>
            </div>
          </section>
        )}

        <section className="m-section m-category-section">
          <div className="m-chip-row" role="group" aria-label="曲谱分类">
            {M_CATEGORIES.map(item => (
              <Button
                key={item}
                variant="ghost"
                className={`m-chip ${category === item ? 'is-active' : ''}`}
                aria-pressed={category === item}
                onClick={() => setCategory(item)}
              >
                {item}
              </Button>
            ))}
          </div>
        </section>

        <section className="m-section m-list-section">
          <SectionHeader
            title={normalizedQuery ? `搜索结果 · ${filtered.length}` : '热门与精选曲谱'}
            subtitle={normalizedQuery ? '找到就能直接听' : '点击即听 · 自动适配手机排谱'}
            icon={normalizedQuery ? 'search' : 'local_fire_department'}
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
                    <Button variant="secondary" onClick={() => setQuery('')}>清空搜索</Button>
                  ) : (
                    <Button variant="secondary" onClick={() => setCategory('全部')}>查看全部</Button>
                  )}
                  <Button variant="primary" onClick={() => setGlobalSheet('create')}><Icon name="add" />创建曲谱</Button>
                </div>
              )}
            />
          )}
        </section>
      </div>
    </div>
  );
};
