import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cloudScoresText as cloudCopy } from '../../cloudScoresConfig';
import { useCloudScoreSync } from '../../hooks/useCloudScoreSync';
import type { MAccountAuthMode } from '../account';
import { M_ACCOUNT_COPY } from '../accountConfig';
import { getAllMScores } from '../catalog';
import { M_FOLDERS } from '../config';
import { useMStore } from '../store';
import {
  getMCloudTopEntry,
  shouldShowMCloudSyncCard,
  shouldShowMCloudSyncTopEntry,
} from '../cloudScoreConfig';
import type { MLibraryTab, MScoreEntry } from '../types';
import { Button, EmptyState, Icon, IconButton, SegmentedControl } from '../ui';
import { MAccountAuthSheet } from '../components/AccountAuthSheet';
import { SectionHeader, TopBar } from '../components/Chrome';
import { CloudScoreManageSheet } from '../components/CloudScoreManageSheet';
import { CloudScoreSyncCard } from '../components/CloudScoreSyncCard';
import { ScoreRow } from '../components/ScoreRow';

export const LibraryPage: React.FC = () => {
  const navigate = useNavigate();
  const preferences = useMStore(state => state.preferences);
  const myScores = useMStore(state => state.myScores);
  const notify = useMStore(state => state.notify);
  const cloud = useCloudScoreSync();
  const [tab, setTab] = useState<MLibraryTab>('mine');
  const [folder, setFolder] = useState('全部');
  const [authOpen, setAuthOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const showCloudCard = shouldShowMCloudSyncCard(cloud);
  const showTopEntry = shouldShowMCloudSyncTopEntry(cloud);
  const topEntry = getMCloudTopEntry(cloud);
  const topEntryRef = useRef<HTMLButtonElement>(null);
  const cloudCardWasVisibleRef = useRef(false);
  const cloudFocusInCardRef = useRef(false);
  useEffect(() => {
    if (!showCloudCard && cloudCardWasVisibleRef.current) {
      if (cloudFocusInCardRef.current) {
        cloudFocusInCardRef.current = false;
        topEntryRef.current?.focus({ preventScroll: true });
      }
    }
    cloudCardWasVisibleRef.current = showCloudCard;
  }, [showCloudCard]);
  const allScores = useMemo(() => getAllMScores(myScores), [myScores]);
  const recentScores = preferences.recentIds.flatMap(id => {
    const score = allScores.find(item => item.id === id);
    return score ? [score] : [];
  });
  const mineScores = allScores
    .filter(score => folder === '全部' || score.folder === folder)
    .sort((a, b) => Number(a.builtIn) - Number(b.builtIn));
  const scores: readonly MScoreEntry[] = tab === 'mine' ? mineScores : recentScores;

  const handleAuthenticated = (nickname: string, mode: MAccountAuthMode) => {
    setAuthOpen(false);
    notify(mode === 'register'
      ? M_ACCOUNT_COPY.registerSuccess(nickname)
      : M_ACCOUNT_COPY.loginSuccess(nickname));
  };

  const emptyContent = tab === 'recent'
    ? { icon: 'history', title: '还没有最近浏览', description: '打开一首曲谱后，这里会记住你最近看过的谱。' }
    : folder === '我的创作'
      ? { icon: 'edit_note', title: '还没有自己的创作', description: '从空白曲谱开始，或粘贴 AI 转写的简谱源码。' }
      : { icon: 'folder_open', title: '这个分类还没有曲谱', description: '切换分类看看，或导入一首自己的曲谱。' };

  return (
    <div className="m-page m-page--library">
      <TopBar>
        <h1 className="m-page-title">我的谱夹</h1>
        {showTopEntry && (
          <div className="m-top-actions">
            <IconButton
              ref={topEntryRef}
              icon={topEntry.icon}
              label={topEntry.label}
              tone="muted"
              className={`m-cloud-top-entry${topEntry.spinning ? ' is-syncing' : ''}`}
              data-cloud-top-entry-state={topEntry.state}
              onClick={() => setManageOpen(true)}
            />
          </div>
        )}
      </TopBar>

      <div className="m-segment-bar">
        <SegmentedControl
          label="谱夹视图"
          value={tab}
          onChange={setTab}
          options={[
            { id: 'mine', label: '我的曲谱' },
            { id: 'recent', label: '最近浏览' },
          ]}
        />
      </div>

      <div className="m-page-scroll">
        {tab === 'mine' && showCloudCard && (
          <div
            className="contents"
            onFocus={() => { cloudFocusInCardRef.current = true; }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                cloudFocusInCardRef.current = false;
              }
            }}
          >
            <CloudScoreSyncCard
              onOpenLogin={() => setAuthOpen(true)}
              onOpenManage={() => setManageOpen(true)}
            />
          </div>
        )}
        {tab === 'mine' && (
          <section className="m-section m-category-section">
            <div className="m-chip-row" role="group" aria-label="谱夹分类">
              {M_FOLDERS.map(item => (
                <Button
                  key={item}
                  variant="ghost"
                  className={`m-chip ${folder === item ? 'is-active' : ''}`}
                  aria-pressed={folder === item}
                  onClick={() => setFolder(item)}
                >
                  {item}
                </Button>
              ))}
            </div>
          </section>
        )}

        <section className="m-section m-list-section">
          <SectionHeader
            title={tab === 'mine' ? (folder === '全部' ? '全部曲谱' : folder) : '最近浏览'}
            subtitle={`共 ${scores.length} 首`}
          />
          {scores.length > 0 ? (
            <div className="m-score-list">
              {scores.map((score) => {
                const rawItem = tab === 'mine' && cloud.enabled && !score.builtIn
                  ? cloud.itemStates[score.id]
                  : undefined;
                const item = rawItem && rawItem.status !== 'synced' ? rawItem : undefined;
                const statusTitle = item
                  ? item.status === 'invalid' && item.reason
                    ? item.reason
                    : cloudCopy.itemTooltip[item.status]
                  : undefined;
                return (
                  <ScoreRow
                    key={score.id}
                    score={score}
                    cloudStatus={item?.status}
                    cloudStatusTitle={statusTitle}
                  />
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon={emptyContent.icon}
              title={emptyContent.title}
              description={emptyContent.description}
              action={(
                <div className="m-empty-actions">
                  {tab !== 'mine' ? (
                    <Button variant="secondary" onClick={() => navigate('/')}>去首页找谱</Button>
                  ) : (
                    <Button variant="secondary" onClick={() => setFolder('全部')}>查看全部</Button>
                  )}
                  <Button variant="primary" onClick={() => navigate('/tools')}><Icon name="add" />创建曲谱</Button>
                </div>
              )}
            />
          )}
        </section>
      </div>
      <CloudScoreManageSheet open={manageOpen} onClose={() => setManageOpen(false)} />
      <MAccountAuthSheet
        open={authOpen}
        onOpenChange={setAuthOpen}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
};
