import React from 'react';
import PracticeHeatmap from './PracticeHeatmap';
import CommunityPracticeCalendar from '../CommunityScores/CommunityPracticeCalendar';
import type { PracticeHeatmapData } from '../../services/practiceLog';
import { shouldShowCommunityPracticeCalendar } from '../../communityScoresConfig';
import { shouldShowPracticePanel } from '../../practicePanelConfig';

interface MyScoresPracticePanelProps {
  readonly libraryTab: string;
  readonly isSearching: boolean;
  readonly personalData: PracticeHeatmapData;
  readonly communityRefreshKey?: number;
}

/**
 * 「我的谱子」底部练习记录卡片：
 * 个人分类与搜索保留本机热力图和下载；社区分类显示公开的社区练习记录；
 * 示例曲谱与竹笛入门不显示。
 */
const MyScoresPracticePanel: React.FC<MyScoresPracticePanelProps> = ({
  libraryTab, isSearching, personalData, communityRefreshKey = 0,
}) => {
  if (!shouldShowPracticePanel(libraryTab)) return null;
  if (shouldShowCommunityPracticeCalendar(libraryTab, isSearching)) {
    return <CommunityPracticeCalendar refreshKey={communityRefreshKey} />;
  }
  return <PracticeHeatmap data={personalData} />;
};

export default MyScoresPracticePanel;
