import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { trackProductFeature } from '../../services/productAnalytics';
import { getAllMScores } from '../catalog';
import { getMDefaultInstrumentKey, getMInstrument } from '../config';
import { computePracticeStats, formatPracticeDate, formatPracticeMinutes } from '../practiceStats';
import { useMStore } from '../store';
import { Button, EmptyState, Icon } from '../ui';
import { SectionHeader, TopBar } from '../components/Chrome';
import { InstrumentPickerSheet } from '../components/InstrumentPickerSheet';
import { ScoreRow } from '../components/ScoreRow';

export const PracticePage: React.FC = () => {
  const preferences = useMStore(state => state.preferences);
  const myScores = useMStore(state => state.myScores);
  const updatePreferences = useMStore(state => state.updatePreferences);
  const notify = useMStore(state => state.notify);
  const [pickerOpen, setPickerOpen] = useState(false);
  const instrument = getMInstrument(preferences.instrumentId, preferences.instrumentKey);
  const allScores = useMemo(() => getAllMScores(myScores), [myScores]);
  const stats = useMemo(() => computePracticeStats(preferences.practiceHistory), [preferences.practiceHistory]);
  const recent = preferences.practiceHistory.slice(0, 3);
  const recommended = allScores.filter(score => instrument.id === 'general'
    || score.instruments.some(name => name === instrument.name || name === instrument.short));
  const recommendedList = (recommended.length > 0 ? recommended : allScores).slice(0, 4);

  useEffect(() => {
    trackProductFeature('practice_history');
  }, []);

  const handlePick = (id: typeof preferences.instrumentId) => {
    const keepCalibration = id === preferences.instrumentId;
    const instrumentKey = keepCalibration ? preferences.instrumentKey : getMDefaultInstrumentKey(id);
    updatePreferences({
      instrumentId: id,
      instrumentKey,
      instrumentCalibration: keepCalibration ? preferences.instrumentCalibration : null,
    });
    notify(`已记住主修乐器：${getMInstrument(id, instrumentKey).short}`);
  };

  return (
    <div className="m-page m-page--practice">
      <TopBar>
        <h1 className="m-page-title">乐器练习</h1>
        <Button variant="ghost" className="m-meta-chip" onClick={() => setPickerOpen(true)} aria-haspopup="dialog" aria-label={`切换练习乐器，当前为${instrument.short}`}>
          <Icon name={instrument.icon} />
          <span>{instrument.short}</span>
        </Button>
      </TopBar>

      <div className="m-page-scroll">
        <section className="m-section">
          <div className="m-instrument-hero">
            <span className="m-pick-icon" aria-hidden="true"><Icon name={instrument.icon} /></span>
            <div>
              <p>当前练习乐器</p>
              <h2>{instrument.short}</h2>
            </div>
          </div>
        </section>

        <section className="m-section">
          <SectionHeader title="练习统计" icon="insights" />
          <div className="m-stats-strip" aria-label="练琴统计">
            <div className="m-stat-box">
              <strong className="m-stat-value">{stats.weekMinutes}<span>分</span></strong>
              <span>本周练琴</span>
            </div>
            <div className="m-stat-box">
              <strong className="m-stat-value">{stats.streakDays}<span>天</span></strong>
              <span>连续打卡</span>
            </div>
            <div className="m-stat-box">
              <strong className="m-stat-value">{stats.accuracy === null ? '—' : `${stats.accuracy}%`}</strong>
              <span>平均音准</span>
            </div>
          </div>
        </section>

        <section className="m-section">
          <SectionHeader title={`适合「${instrument.name}」的跟练曲谱`} subtitle="直达跟练模式" icon="track_changes" />
          <div className="m-score-list">
            {recommendedList.map(score => (
              <ScoreRow key={score.id} score={score} mode="practice" compactMeta />
            ))}
          </div>
        </section>

        <section className="m-section m-practice-history-section">
          <SectionHeader title="最近练习记录" icon="insights" />
          {recent.length > 0 ? (
            <div className="m-setting-group">
              {recent.map(record => {
                const recordInstrument = getMInstrument(record.instrumentId);
                return (
                  <Link key={record.id} to={`/score/${record.scoreId}?mode=practice`} className="m-history-row">
                    <span className="m-history-copy">
                      <strong>{record.scoreTitle}</strong>
                      <span>{recordInstrument.short} · {formatPracticeDate(record.at)}</span>
                    </span>
                    <span className="m-history-meta">
                      <strong>{record.accuracy === null ? '—' : `${record.accuracy} 分`}</strong>
                      <span>{formatPracticeMinutes(record.seconds)} 分钟</span>
                    </span>
                    <Icon name="chevron_right" />
                  </Link>
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon="self_improvement"
              title="还没有练习记录"
              description="打开一首曲谱，在「跟练」或「测评」里开始第一次练习。"
            />
          )}
        </section>
      </div>

      <InstrumentPickerSheet placement="center" open={pickerOpen} onClose={() => setPickerOpen(false)} value={instrument.id} onPick={handlePick} />
    </div>
  );
};
