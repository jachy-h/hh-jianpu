import React from 'react';
import CommunityPracticeCalendar from '../CommunityScores/CommunityPracticeCalendar';
import { shouldShowCommunityPracticeCalendar } from '../../communityScoresConfig';
import { shouldShowPracticePanel } from '../../practicePanelConfig';

interface MyScoresPracticePanelProps {
  readonly libraryTab: string;
  readonly isSearching: boolean;
  readonly communityRefreshKey?: number;
}

/**
 * 「我的谱子」底部练习记录卡片：
 * 个人热力图已移至个人中心（/me），这里仅在社区分类且未搜索时显示公开的社区练习记录。
 */
const MyScoresPracticePanel: React.FC<MyScoresPracticePanelProps> = ({
  libraryTab, isSearching, communityRefreshKey = 0,
}) => {
  if (!shouldShowPracticePanel(libraryTab)) return null;
  if (shouldShowCommunityPracticeCalendar(libraryTab, isSearching)) {
    return <CommunityPracticeCalendar refreshKey={communityRefreshKey} />;
  }
  return null;
};

export default MyScoresPracticePanel;
