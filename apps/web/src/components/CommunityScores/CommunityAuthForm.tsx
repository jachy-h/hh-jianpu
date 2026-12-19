import { Input } from '../ui/shadcn';
import React, { useRef, useState } from 'react';
import { communityText as copy } from '../../communityScoresConfig';
import { registerCommunityAccount, signInToCommunity } from '../../services/communityScores';
import ButtonTip from '../ui/ButtonTip';

interface CommunityAuthFormProps {
  readonly onAuthenticated: (nickname: string) => void;
  readonly onBusyChange?: (busy: boolean) => void;
}

const CommunityAuthForm: React.FC<CommunityAuthFormProps> = ({ onAuthenticated, onBusyChange }) => {
  const [registering, setRegistering] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [invite, setInvite] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    onBusyChange?.(true);
    setMessage('');
    let result: string | undefined;
    try {
      result = registering
        ? await registerCommunityAccount({ username, password, invite })
        : await signInToCommunity({ username, password });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : registering ? copy.registerError : copy.authError);
    } finally {
      locked.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
    if (result) {
      onAuthenticated(result);
    }
  };

  const inputClass = 'field-control w-full px-3 py-2';
  const label = registering ? copy.createAccount : copy.login;
  const toggle = registering ? copy.login : copy.register;

  return (
    <form className="space-y-3" onSubmit={event => void handleSubmit(event)} aria-busy={busy}>
      <p className="text-xs leading-5 text-secondary">{copy.practiceMergeOnLogin}</p>
      <fieldset className="space-y-3" disabled={busy}>
        <label className="block space-y-1 text-sm">
          <span>{copy.username}</span>
          <Input required autoComplete="username" autoCapitalize="none" spellCheck={false} className={inputClass}
            title={copy.usernameHint} pattern="[A-Za-z0-9_]{3,24}" value={username}
            onChange={event => setUsername(event.target.value)} />
        </label>
        <label className="block space-y-1 text-sm">
          <span>{copy.password}</span>
          <Input type="password" required autoComplete={registering ? 'new-password' : 'current-password'} className={inputClass}
            minLength={registering ? 10 : undefined} title={registering ? copy.passwordHint : undefined}
            value={password} onChange={event => setPassword(event.target.value)} />
        </label>
        {registering && <label className="block space-y-1 text-sm">
          <span>{copy.invite}</span>
          <Input required autoComplete="off" autoCapitalize="characters" spellCheck={false} className={inputClass}
            pattern="[0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{6}" title={copy.inviteHint}
            value={invite} onChange={event => setInvite(event.target.value)} />
        </label>}
        <div className="flex flex-wrap gap-2">
          <ButtonTip tipContent={label} variant="primary" type="submit" disabled={busy}>{label}</ButtonTip>
          <ButtonTip type="button" tipContent={toggle} disabled={busy} onClick={() => {
            setMessage('');
            setPassword('');
            setRegistering(!registering);
          }}>{toggle}</ButtonTip>
        </div>
      </fieldset>
      {message && <p role="alert" className="text-sm text-error">{message}</p>}
    </form>
  );
};

export default CommunityAuthForm;
