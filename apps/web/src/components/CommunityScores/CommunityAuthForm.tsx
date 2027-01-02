import { Input, Button } from '../ui/shadcn';
import { Tabs, TabsList, TabsTrigger } from '../ui/Tabs';
import React, { useRef, useState } from 'react';
import { COMMUNITY_EMAIL_MAX_LENGTH, communityText as copy } from '../../communityScoresConfig';
import { registerCommunityAccount, signInToCommunity } from '../../services/communityScores';
import { notifyCommunityAccountChanged } from '../../services/communityEvents';

interface CommunityAuthFormProps {
  readonly onAuthenticated: (nickname: string) => void;
  readonly onBusyChange?: (busy: boolean) => void;
}

const CommunityAuthForm: React.FC<CommunityAuthFormProps> = ({ onAuthenticated, onBusyChange }) => {
  const [registering, setRegistering] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
        ? await registerCommunityAccount({ email, password })
        : await signInToCommunity({ identifier, password });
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
    if (nextRegistering && !email && identifier.includes('@')) setEmail(identifier);
    if (!nextRegistering && !identifier && email) setIdentifier(email);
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
          {registering ? (
            <label className="block space-y-1 text-sm">
              <span className="font-medium text-ink">{copy.email}</span>
              <Input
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
              <span className="block text-xs leading-5 text-secondary">{copy.emailHint}</span>
            </label>
          ) : (
            <label className="block space-y-1 text-sm">
              <span className="font-medium text-ink">{copy.loginIdentifier}</span>
              <Input
                required
                autoFocus
                data-modal-autofocus
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                className="w-full"
                value={identifier}
                onChange={event => setIdentifier(event.target.value)}
              />
              <span className="block text-xs leading-5 text-secondary">{copy.loginIdentifierHint}</span>
            </label>
          )}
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
