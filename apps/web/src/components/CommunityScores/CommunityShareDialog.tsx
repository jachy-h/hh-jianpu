import React, { useRef, useState } from 'react';
import ButtonTip from '../ui/ButtonTip';
import Modal from '../ui/Modal';
import CommunityAuthForm from './CommunityAuthForm';
import { communityText as copy } from '../../communityScoresConfig';
import {
  communityConfigured, communityTitleKey, getCommunityClient, getCommunityNickname, prepareCommunityScore, publishCommunityScore,
  type PublishRequest, type PublishResult,
} from '../../services/communityScores';
import type { MyScore } from '../../services/myScores';

interface CommunityShareDialogProps {
  readonly score: MyScore;
  readonly onClose: () => void;
  readonly onPracticeCard: () => void;
  readonly onViewCommunity: () => void;
}

type Conflict = Extract<PublishResult, { status: 'published' | 'conflict' }>;
type Step = 'choose' | 'auth' | 'confirm' | 'conflict' | 'overwrite' | 'rename' | 'done';

const CommunityShareDialog: React.FC<CommunityShareDialogProps> = ({ score, onClose, onPracticeCard, onViewCommunity }) => {
  const [step, setStep] = useState<Step>('choose');
  const [nickname, setNickname] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [conflict, setConflict] = useState<Conflict>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const locked = useRef(false);
  const lastRequest = useRef<PublishRequest>();
  const original = prepareCommunityScore(score.source, score.title);

  const handleAction = async (action: () => Promise<void>, failure: string) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch {
      setMessage(failure);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  const handleChooseCommunity = () => {
    if (!communityConfigured) {
      setMessage(copy.unavailable);
      return;
    }
    if ('error' in original) {
      setMessage(original.error);
      return;
    }
    void handleAction(async () => {
      const account = await getCommunityNickname();
      setNickname(account ?? '');
      setStep(account ? 'confirm' : 'auth');
    }, copy.profileError);
  };

  const handleSignOut = () => void handleAction(async () => {
    const client = await getCommunityClient();
    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) throw error;
    lastRequest.current = undefined;
    setNickname('');
    setStep('auth');
  }, copy.authError);

  const handlePublish = (mode: 'initial' | 'overwrite' | 'rename') => {
    const title = mode === 'rename' ? newTitle : mode === 'overwrite' ? conflict?.title ?? score.title : score.title;
    const candidate = prepareCommunityScore(score.source, title);
    if ('error' in candidate) {
      setMessage(candidate.error);
      return;
    }
    if (mode === 'rename' && communityTitleKey(candidate.title) === communityTitleKey(score.title)) {
      setMessage(copy.needsNewTitle);
      return;
    }
    const target = mode === 'overwrite' && conflict ? { id: conflict.id, version: conflict.version } : undefined;
    const previous = lastRequest.current;
    const sameRequest = previous && previous.title === candidate.title && previous.source === candidate.source
      && previous.target?.id === target?.id && previous.target?.version === target?.version;
    const request = sameRequest ? previous : { ...candidate, target, submissionId: crypto.randomUUID() };
    lastRequest.current = request;

    void handleAction(async () => {
      const result = await publishCommunityScore(request);
      lastRequest.current = undefined;
      if (result.status === 'published') {
        setStep('done');
      } else if (result.status === 'missing') {
        setStep('confirm');
        setMessage(copy.missing);
      } else if (mode === 'rename') {
        setMessage(copy.nameTaken);
      } else {
        setConflict(result);
        setStep('conflict');
        if (mode === 'overwrite') setMessage(copy.newerVersion);
      }
    }, copy.publishError);
  };

  const handleStep = (next: Step) => {
    setMessage('');
    setStep(next);
  };

  const inputClass = 'field-control w-full px-3 py-2';
  const primary = (label: string, onClick: () => void, disabled = false) => (
    <ButtonTip tipContent={label} variant="primary" disabled={busy || disabled} onClick={onClick}>{label}</ButtonTip>
  );

  return (
    <Modal open onClose={() => { if (!locked.current && !authBusy) onClose(); }} labelledBy="community-share-title" className="max-w-md">
      <div className="space-y-4 overflow-y-auto p-5" aria-busy={busy}>
        <h2 id="community-share-title" className="text-lg font-semibold">{copy.share}</h2>
        <p className="break-words text-sm font-medium">{score.title}</p>
        {step === 'choose' && (
          <div className="flex flex-wrap gap-2">
            {primary(copy.shareToCommunity, handleChooseCommunity)}
            <ButtonTip tipContent={copy.practiceCard} disabled onClick={onPracticeCard}>{copy.practiceCard}</ButtonTip>
          </div>
        )}
        {step === 'auth' && <>
          <p className="text-sm text-secondary">{copy.signIn}</p>
          <CommunityAuthForm onBusyChange={setAuthBusy} onAuthenticated={account => {
            setNickname(account);
            setStep('confirm');
          }} />
        </>}
        {step === 'confirm' && (
          <>
            <p className="text-sm text-secondary">{copy.publicNotice}</p>
            <p className="break-words text-sm text-secondary">{copy.sharedBy} · {nickname}</p>
            <div className="flex flex-wrap gap-2">
              {primary(copy.publish, () => handlePublish('initial'))}
              <ButtonTip tipContent={copy.switchAccount} disabled={busy} onClick={handleSignOut}>{copy.switchAccount}</ButtonTip>
            </div>
          </>
        )}
        {(step === 'conflict' || step === 'overwrite') && conflict && (
          <>
            <p className="text-sm">{step === 'overwrite' ? copy.overwriteNotice : conflict.can_overwrite ? copy.owned : copy.taken}</p>
            <p className="break-words text-sm text-secondary">
              {conflict.title} · 第 {conflict.version} 版 · {new Date(conflict.updated_at).toLocaleString()}
            </p>
            <div className="flex flex-wrap gap-2">
              {step === 'overwrite'
                ? primary(copy.confirmOverwrite, () => handlePublish('overwrite'))
                : primary(copy.overwrite, () => handleStep('overwrite'), !conflict.can_overwrite)}
              <ButtonTip tipContent={step === 'overwrite' ? copy.cancel : copy.saveAs} disabled={busy} onClick={() => handleStep(step === 'overwrite' ? 'conflict' : 'rename')}>
                {step === 'overwrite' ? copy.cancel : copy.saveAs}
              </ButtonTip>
            </div>
          </>
        )}
        {step === 'rename' && (
          <form className="space-y-3" onSubmit={event => { event.preventDefault(); handlePublish('rename'); }}>
            <label className="block space-y-1 text-sm">
              <span>{copy.newTitle}</span>
              <input required className={inputClass} value={newTitle} disabled={busy}
                onChange={event => setNewTitle(event.target.value)} />
            </label>
            <div className="flex flex-wrap gap-2">
              <ButtonTip tipContent={copy.saveAs} variant="primary" type="submit" disabled={busy}>{copy.saveAs}</ButtonTip>
              <ButtonTip type="button" tipContent={copy.cancel} disabled={busy} onClick={() => handleStep('conflict')}>{copy.cancel}</ButtonTip>
            </div>
          </form>
        )}
        {step === 'done' && <>
          <p role="status" className="text-sm">{copy.published}</p>
          {primary(copy.viewCommunity, onViewCommunity)}
        </>}
        {busy && <p role="status" className="text-sm text-secondary">{copy.publishing}</p>}
        {message && <p role="alert" className="text-sm text-error">{message}</p>}
        <div className="flex justify-end"><ButtonTip tipContent={copy.close} disabled={busy || authBusy} onClick={onClose}>{copy.close}</ButtonTip></div>
      </div>
    </Modal>
  );
};

export default CommunityShareDialog;
