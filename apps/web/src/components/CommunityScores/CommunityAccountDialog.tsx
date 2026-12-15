import React, { useEffect, useRef, useState } from 'react';
import { communityText as copy } from '../../communityScoresConfig';
import { getCommunityClient, getCommunityNickname, updateCommunityNickname } from '../../services/communityScores';
import ButtonTip from '../ui/ButtonTip';
import Modal from '../ui/Modal';
import Tooltip from '../ui/Tooltip';
import CommunityAuthForm from './CommunityAuthForm';

interface CommunityAccountDialogProps {
  readonly onClose: () => void;
  readonly onNicknameChanged: () => void;
}

const CommunityAccountDialog: React.FC<CommunityAccountDialogProps> = ({ onClose, onNicknameChanged }) => {
  const [account, setAccount] = useState<string | null>();
  const [nickname, setNickname] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const lock = useRef(false);

  useEffect(() => {
    let active = true;
    void getCommunityNickname().then(value => {
      if (!active) return;
      setAccount(value);
      setNickname(value ?? '');
      setLoaded(true);
    }).catch(() => { if (active) setMessage(copy.profileError); });
    return () => { active = false; };
  }, [attempt]);

  const handleAction = async (action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error && error.message === copy.nicknameError ? copy.nicknameError : copy.profileError);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const handleSaveNickname = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleAction(async () => {
      const value = await updateCommunityNickname(nickname);
      setAccount(value);
      setNickname(value);
      setMessage(copy.nicknameSaved);
      onNicknameChanged();
    });
  };

  const handleSignOut = () => void handleAction(async () => {
    const client = await getCommunityClient();
    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) throw error;
    setAccount(null);
    setNickname('');
  });

  return (
    <Modal open onClose={() => { if (!busy) onClose(); }} labelledBy="community-account-title" className="max-w-md">
      <div className="space-y-4 overflow-y-auto p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id="community-account-title" className="text-lg font-semibold">{copy.communityAccount}</h2>
          <Tooltip content={copy.close} placement="bottom" disabled={busy}>
            <button type="button" aria-label={copy.close} disabled={busy}
              className="-mr-1 -mt-1 shrink-0 rounded-md p-1.5 text-secondary transition-colors enabled:hover:bg-selection enabled:hover:text-ink disabled:opacity-50"
              onClick={onClose}>
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </Tooltip>
        </div>
        {!loaded && !message && <p role="status" className="text-sm">{copy.loadingAccount}</p>}
        {!loaded && message && <ButtonTip tipContent={copy.retry} onClick={() => {
          setMessage('');
          setAttempt(previous => previous + 1);
        }}>{copy.retry}</ButtonTip>}
        {loaded && (account ? (
          <form className="space-y-3" onSubmit={handleSaveNickname}>
            <label className="block space-y-1 text-sm">
              <span>{copy.editNickname}</span>
              <input required autoComplete="nickname" disabled={busy} value={nickname}
                className="w-full rounded-lg border border-control-border bg-score-paper px-3 py-2"
                onChange={event => setNickname(event.target.value)} />
            </label>
            <div className="flex flex-wrap gap-2">
              <ButtonTip type="submit" variant="primary" tipContent={copy.saveNickname} disabled={busy || nickname.trim() === account}>
                {copy.saveNickname}
              </ButtonTip>
              <ButtonTip type="button" tipContent={copy.switchAccount} disabled={busy} onClick={handleSignOut}>
                {copy.switchAccount}
              </ButtonTip>
            </div>
          </form>
        ) : (
          <CommunityAuthForm onBusyChange={setBusy} onAuthenticated={value => {
            setAccount(value);
            setNickname(value);
          }} />
        ))}
        {message && <p role={message === copy.nicknameSaved ? 'status' : 'alert'} className="text-sm">{message}</p>}
      </div>
    </Modal>
  );
};

export default CommunityAccountDialog;
