import React from 'react';
import { communityText as copy } from '../../communityScoresConfig';
import CommunityAuthForm from './CommunityAuthForm';

interface CommunityLoginHeadingProps {
  readonly titleId: string;
  readonly descriptionId?: string;
}

export const CommunityLoginHeading: React.FC<CommunityLoginHeadingProps> = ({ titleId, descriptionId }) => (
  <div className="flex min-w-0 items-start gap-3">
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-selection text-link" aria-hidden="true">
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <circle cx="12" cy="8" r="3.5" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M5 20a7 7 0 0 1 14 0" />
      </svg>
    </span>
    <div className="min-w-0 space-y-0.5">
      <h2 id={titleId} className="text-lg font-semibold">{copy.accountAuthTitle}</h2>
      <p id={descriptionId} className="text-xs leading-5 text-secondary">{copy.accountAuthDescription}</p>
    </div>
  </div>
);

interface CommunityLoginPanelProps {
  readonly onAuthenticated: (nickname: string) => void;
  readonly onBusyChange?: (busy: boolean) => void;
}

/** 个人中心未登录时使用的登录 / 注册面板。 */
const CommunityLoginPanel: React.FC<CommunityLoginPanelProps> = ({ onAuthenticated, onBusyChange }) => (
  <section
    aria-labelledby="community-login-panel-title"
    className="rounded-lg border border-divider bg-paper p-5 shadow-[var(--ui-shadow-panel)]"
  >
    <CommunityLoginHeading
      titleId="community-login-panel-title"
      descriptionId="community-login-panel-desc"
    />
    <div className="mt-4">
      <CommunityAuthForm onAuthenticated={onAuthenticated} onBusyChange={onBusyChange} />
    </div>
  </section>
);

export default CommunityLoginPanel;
