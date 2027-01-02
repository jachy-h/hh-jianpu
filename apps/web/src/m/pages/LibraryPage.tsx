import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getAllMScores } from '../catalog';
import { M_FOLDERS } from '../config';
import { useMStore } from '../store';
import type { MLibraryTab, MScoreEntry } from '../types';
import { Button, EmptyState, Icon, SegmentedControl } from '../ui';
import { SectionHeader, TopBar } from '../components/Chrome';
import { ScoreRow } from '../components/ScoreRow';

export const LibraryPage: React.FC = () => {
  const navigate = useNavigate();
  const preferences = useMStore(state => state.preferences);
  const myScores = useMStore(state => state.myScores);
  const [tab, setTab] = useState<MLibraryTab>('mine');
  const [folder, setFolder] = useState('全部');
  const allScores = useMemo(() => getAllMScores(myScores), [myScores]);
  const recentScores = preferences.recentIds.flatMap(id => {
    const score = allScores.find(item => item.id === id);
    return score ? [score] : [];
  });
  const mineScores = allScores
    .filter(score => folder === '全部' || score.folder === folder)
    .sort((a, b) => Number(a.builtIn) - Number(b.builtIn));
  const scores: readonly MScoreEntry[] = tab === 'mine' ? mineScores : recentScores;

  const emptyContent = tab === 'recent'
    ? { icon: 'history', title: '还没有最近浏览', description: '打开一首曲谱后，这里会记住你最近看过的谱。' }
    : folder === '我的创作'
      ? { icon: 'edit_note', title: '还没有自己的创作', description: '从空白曲谱开始，或粘贴 AI 转写的简谱源码。' }
      : { icon: 'folder_open', title: '这个分类还没有曲谱', description: '切换分类看看，或导入一首自己的曲谱。' };

  return (
    <div className="m-page m-page--library">
      <TopBar>
        <h1 className="m-page-title">我的谱夹</h1>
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
              {scores.map(score => (
                <ScoreRow key={score.id} score={score} />
              ))}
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
    </div>
  );
};
