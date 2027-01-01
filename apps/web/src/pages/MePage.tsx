import React from 'react';
import TopBar from '../components/Layout/TopBar';
import CommunityAccountCenter from '../components/CommunityScores/CommunityAccountCenter';
import { communityText as copy } from '../communityScoresConfig';

/** 主站个人中心：私有社区账号资料、已分享曲谱与练习记录。 */
const MePage: React.FC = () => (
  <div className="hh-panel-enter flex h-dvh flex-col bg-canvas">
    <TopBar backTo="/" />
    <main className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
      <div className="mx-auto w-full max-w-5xl px-[var(--ui-gutter)] py-6 md:py-8">
        <h1 className="sr-only">{copy.accountPageTitle}</h1>
        <CommunityAccountCenter />
      </div>
    </main>
  </div>
);

export default MePage;
