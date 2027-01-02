import React, { useState } from 'react';
import { communityText as copy } from '../../communityScoresConfig';
import type { MAccountAuthMode } from '../account';
import { Sheet } from '../ui';
import { MAccountAuthForm } from './AccountAuthForm';

export interface MAccountAuthSheetProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onAuthenticated: (nickname: string, mode: MAccountAuthMode) => void;
}

/** 「我的」登录 / 注册弹层，请求进行中禁止关闭。 */
export const MAccountAuthSheet: React.FC<MAccountAuthSheetProps> = ({
  open, onOpenChange, onAuthenticated,
}) => {
  const [busy, setBusy] = useState(false);

  return (
    <Sheet
      placement="top"
      open={open}
      onOpenChange={next => { if (!next && busy) return; onOpenChange(next); }}
      title={copy.accountAuthTitle}
    >
      {open && (
        <MAccountAuthForm
          onBusyChange={setBusy}
          onAuthenticated={(nickname, mode) => {
            setBusy(false);
            onAuthenticated(nickname, mode);
          }}
        />
      )}
    </Sheet>
  );
};
