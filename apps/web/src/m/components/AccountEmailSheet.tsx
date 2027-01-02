import React, { useId, useRef, useState } from 'react';
import {
  COMMUNITY_EMAIL_MAX_LENGTH,
  communityText as copy,
} from '../../communityScoresConfig';
import { updateCommunityLoginEmail } from '../../services/communityAccountEmail';
import { Button, Input, Sheet } from '../ui';
import { M_ACCOUNT_COPY } from '../accountConfig';
import { useOnlineStatus } from '../useOnlineStatus';

export interface MAccountEmailSheetProps {
  readonly open: boolean;
  readonly unbound: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onUpdated: (email: string) => void;
}

/** M 站绑定 / 修改登录邮箱弹层，请求进行中禁止关闭。 */
export const MAccountEmailSheet: React.FC<MAccountEmailSheetProps> = ({
  open, unbound, onOpenChange, onUpdated,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const online = useOnlineStatus();
  const locked = useRef(false);
  const idPrefix = useId();
  const emailId = `${idPrefix}-email`;
  const passwordId = `${idPrefix}-password`;
  const notice = unbound ? copy.emailChangeNoticeUnbound : copy.emailChangeNoticeBound;

  const handleOpenChange = (next: boolean) => {
    if (!next && busy) return;
    if (!next) {
      setEmail('');
      setPassword('');
      setMessage('');
    }
    onOpenChange(next);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (locked.current || busy) return;
    if (!online) {
      setMessage(M_ACCOUNT_COPY.authOffline);
      return;
    }
    locked.current = true;
    setBusy(true);
    setMessage('');
    try {
      const saved = await updateCommunityLoginEmail({ email, password });
      setEmail('');
      setPassword('');
      setMessage('');
      onUpdated(saved);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : copy.emailUpdateError);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  return (
    <Sheet
      placement="center"
      open={open}
      onOpenChange={handleOpenChange}
      title={unbound ? copy.bindEmail : copy.changeEmail}
    >
      <p className="m-sheet-paragraph">{notice}</p>
      <form className="m-account-form" onSubmit={event => { void handleSubmit(event); }} aria-busy={busy}>
        <fieldset className="m-account-fields" disabled={busy}>
          <div className="m-field">
            <label htmlFor={emailId}>{copy.newEmail}</label>
            <Input
              id={emailId}
              required
              autoFocus
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={COMMUNITY_EMAIL_MAX_LENGTH}
              value={email}
              onChange={event => setEmail(event.target.value)}
            />
          </div>
          <div className="m-field">
            <label htmlFor={passwordId}>{copy.currentPassword}</label>
            <Input
              id={passwordId}
              required
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={event => setPassword(event.target.value)}
            />
            <span className="m-field-hint">{copy.currentPasswordHint}</span>
          </div>
        </fieldset>
        {!online && (
          <p className="m-warning-panel m-account-offline" role="status">{M_ACCOUNT_COPY.authOffline}</p>
        )}
        <Button
          type="submit"
          variant="primary"
          size="lg"
          block
          disabled={busy || !online}
          aria-busy={busy}
        >
          {busy ? copy.savingEmail : copy.saveEmail}
        </Button>
        {message && <p className="m-form-error" role="alert">{message}</p>}
      </form>
    </Sheet>
  );
};
