import React from 'react';
import PracticeHeatmap from './PracticeHeatmap';
import CommunityPracticeCalendar from '../CommunityScores/CommunityPracticeCalendar';
import type { PracticeHeatmapData, PracticeLog } from '../../services/practiceLog';
import type { PersonalGrowthFeedback } from '../../services/practiceGrowth';
import type { PersonalPracticeStatus } from '../../services/practicePersonal';
import { shouldShowCommunityPracticeCalendar } from '../../communityScoresConfig';
import { shouldShowPracticePanel } from '../../practicePanelConfig';

interface MyScoresPracticePanelProps {
  readonly libraryTab: string;
  readonly isSearching: boolean;
  readonly personalData: PracticeHeatmapData;
  readonly communityRefreshKey?: number;
  readonly personalGrowth?: PersonalGrowthFeedback;
  readonly personalDownloadLog?: PracticeLog;
  readonly personalStatus?: PersonalPracticeStatus;
  readonly personalSyncing?: boolean;
  readonly personalError?: string | null;
  readonly personalIsAccountView?: boolean;
  readonly onRetryPersonal?: () => void;
}

/**
 * 「我的谱子」底部练习记录卡片：
 * 个人分类与搜索保留当前视图（游客或当前账号）的热力图和下载；
 * 社区分类显示公开的社区练习记录；示例曲谱与竹笛入门不显示。
 */
const MyScoresPracticePanel: React.FC<MyScoresPracticePanelProps> = ({
  libraryTab, isSearching, personalData, communityRefreshKey = 0, personalGrowth,
  personalDownloadLog, personalStatus, personalSyncing, personalError,
  personalIsAccountView, onRetryPersonal,
}) => {
  if (!shouldShowPracticePanel(libraryTab)) return null;
  if (shouldShowCommunityPracticeCalendar(libraryTab, isSearching)) {
    return <CommunityPracticeCalendar refreshKey={communityRefreshKey} />;
  }
  const offlineHint = Boolean(personalIsAccountView) && Boolean(
    personalError
    || (typeof navigator !== 'undefined' && navigator.onLine === false)
    || personalStatus === 'loading',
  );
  return (
    <PracticeHeatmap
      data={personalData}
      growth={personalGrowth}
      downloadLog={personalDownloadLog}
      syncStatus={personalStatus}
      syncing={personalSyncing}
      error={personalError}
      isAccountView={personalIsAccountView}
      offlineHint={offlineHint}
      onRetry={onRetryPersonal}
    />
  );
};

export default MyScoresPracticePanel;
