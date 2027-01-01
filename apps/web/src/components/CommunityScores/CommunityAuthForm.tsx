import { Input, Button } from '../ui/shadcn';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/Tabs';
import React, { useRef, useState } from 'react';
import { communityText as copy } from '../../communityScoresConfig';
import { registerCommunityAccount, signInToCommunity } from '../../services/communityScores';
import { notifyCommunityAccountChanged } from '../../services/communityEvents';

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
      notifyCommunityAccountChanged();
      onAuthenticated(result);
    }
  };

  const handleModeChange = (nextMode: string) => {
    if (busy) return;
    const nextRegistering = nextMode === 'register';
    if (nextRegistering === registering) return;
    setMessage('');
    setPassword('');
    if (!nextRegistering) setInvite('');
    setRegistering(nextRegistering);
  };

  const label = registering ? copy.createAccount : copy.login;

  return (
    <Tabs value={registering ? 'register' : 'login'} onValueChange={handleModeChange}>
      <TabsList className="grid w-full grid-cols-2" aria-label={copy.accountAuthModeLabel}>
        <TabsTrigger className="w-full" value="login" disabled={busy}>{copy.login}</TabsTrigger>
        <TabsTrigger className="w-full" value="register" disabled={busy}>{copy.register}</TabsTrigger>
      </TabsList>
      <form className="mt-4 space-y-4" onSubmit={event => void handleSubmit(event)} aria-busy={busy}>
        <p className="text-xs leading-5 text-secondary">{copy.practiceMergeOnLogin}</p>
        <fieldset className="space-y-3" disabled={busy}>
          <label className="block space-y-1 text-sm">
            <span className="font-medium text-ink">{copy.username}</span>
            <Input
              required
              autoFocus
              data-modal-autofocus
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              className="w-full"
              title={copy.usernameHint}
              pattern="[A-Za-z0-9_]{3,24}"
              value={username}
              onChange={event => setUsername(event.target.value)}
            />
            <span className="block text-xs leading-5 text-secondary">{copy.usernameHint}</span>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium text-ink">{copy.password}</span>
            <Input
              type="password"
              required
              autoComplete={registering ? 'new-password' : 'current-password'}
              className="w-full"
              minLength={registering ? 10 : undefined}
              title={registering ? copy.passwordHint : undefined}
              value={password}
              onChange={event => setPassword(event.target.value)}
            />
            {registering && <span className="block text-xs leading-5 text-secondary">{copy.passwordHint}</span>}
          </label>
          <TabsContent value="register" className="space-y-3 focus-visible:outline-none">
            <label className="block space-y-1 text-sm">
              <span className="font-medium text-ink">{copy.invite}</span>
              <Input
                required
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="w-full"
                pattern="[0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{6}"
                title={copy.inviteHint}
                value={invite}
                onChange={event => setInvite(event.target.value)}
              />
              <span className="block text-xs leading-5 text-secondary">{copy.inviteHint}</span>
            </label>
          </TabsContent>
          <Button type="submit" className="w-full" disabled={busy} aria-busy={busy}>
            {label}
          </Button>
        </fieldset>
        {message && (
          <p role="alert" className="rounded-md border border-error/30 bg-error-soft px-3 py-2 text-sm leading-5 text-error">
            {message}
          </p>
        )}
      </form>
    </Tabs>
  );
};

export default CommunityAuthForm;
