import React, { useId, useRef, useState } from 'react';
import {
  COMMUNITY_EMAIL_MAX_LENGTH,
  communityText as copy,
} from '../../communityScoresConfig';
import { updateCommunityLoginEmail } from '../../services/communityAccountEmail';
import { Button, Input } from '../ui/shadcn';
import Modal from '../ui/Modal';
import Tooltip from '../ui/Tooltip';

interface CommunityEmailDialogProps {
  readonly unbound: boolean;
  readonly onClose: () => void;
  readonly onUpdated: (email: string) => void;
}

/** 绑定或修改社区账号登录邮箱的弹窗。 */
const CommunityEmailDialog: React.FC<CommunityEmailDialogProps> = ({
  unbound, onClose, onUpdated,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const idPrefix = useId();
  const titleId = `${idPrefix}-title`;
  const descId = `${idPrefix}-description`;
  const emailId = `${idPrefix}-email`;
  const passwordId = `${idPrefix}-password`;
  const notice = unbound ? copy.emailChangeNoticeUnbound : copy.emailChangeNoticeBound;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage('');
    try {
      const saved = await updateCommunityLoginEmail({ email, password });
      onUpdated(saved);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : copy.emailUpdateError);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => { if (!busy) onClose(); }}
      labelledBy={titleId}
      describedBy={descId}
      className="max-w-[420px]"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col" aria-busy={busy}>
        <header className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
          <div className="min-w-0 space-y-0.5">
            <h2 id={titleId} className="text-lg font-semibold">
              {unbound ? copy.bindEmail : copy.changeEmail}
            </h2>
            <p id={descId} className="text-xs leading-5 text-secondary">{notice}</p>
          </div>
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
        <form className="space-y-4 overflow-y-auto px-5 pb-5 pt-2" onSubmit={event => void handleSubmit(event)}>
          <label className="block space-y-1 text-sm" htmlFor={emailId}>
            <span className="font-medium text-ink">{copy.newEmail}</span>
            <Input
              id={emailId}
              required
              autoFocus
              data-modal-autofocus
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={COMMUNITY_EMAIL_MAX_LENGTH}
              className="w-full"
              value={email}
              onChange={event => setEmail(event.target.value)}
            />
          </label>
          <label className="block space-y-1 text-sm" htmlFor={passwordId}>
            <span className="font-medium text-ink">{copy.currentPassword}</span>
            <Input
              id={passwordId}
              required
              type="password"
              autoComplete="current-password"
              className="w-full"
              value={password}
              onChange={event => setPassword(event.target.value)}
            />
            <span className="block text-xs leading-5 text-secondary">{copy.currentPasswordHint}</span>
          </label>
          {message && (
            <p role="alert" className="rounded-md border border-error/30 bg-error-soft px-3 py-2 text-sm leading-5 text-error">
              {message}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              {copy.cancel}
            </Button>
            <Button type="submit" disabled={busy} aria-busy={busy}>
              {busy ? copy.savingEmail : copy.saveEmail}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
};

export default CommunityEmailDialog;
