import React, { useState } from 'react';
import { communityText as copy } from '../../communityScoresConfig';
import { Button } from '../ui/shadcn';
import Modal from '../ui/Modal';
import Tooltip from '../ui/Tooltip';
import CommunityAuthForm from './CommunityAuthForm';
import { CommunityLoginHeading } from './CommunityLoginPanel';

interface CommunityLoginDialogProps {
  readonly onClose: () => void;
  readonly onAuthenticated: (nickname: string) => void;
}

/** 未登录时从顶栏打开的轻量登录 / 注册弹窗。 */
const CommunityLoginDialog: React.FC<CommunityLoginDialogProps> = ({ onClose, onAuthenticated }) => {
  const [busy, setBusy] = useState(false);

  return (
    <Modal
      open
      onClose={() => { if (!busy) onClose(); }}
      labelledBy="community-login-dialog-title"
      describedBy="community-login-dialog-desc"
      className="max-w-[420px]"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col" aria-busy={busy}>
        <header className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
          <CommunityLoginHeading
            titleId="community-login-dialog-title"
            descriptionId="community-login-dialog-desc"
          />
          <Tooltip content={copy.close} placement="bottom" disabled={busy}>
            <Button
              variant="ghost"
              size="icon"
              type="button"
              aria-label={copy.close}
              disabled={busy}
              className="-mr-1 -mt-1 shrink-0 text-secondary"
              onClick={onClose}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </Button>
          </Tooltip>
        </header>
        <div className="overflow-y-auto px-5 pb-5 pt-2">
          <CommunityAuthForm onBusyChange={setBusy} onAuthenticated={onAuthenticated} />
        </div>
      </div>
    </Modal>
  );
};

export default CommunityLoginDialog;
