import React, { useId, useRef, useState } from 'react';
import {
  COMMUNITY_EMAIL_MAX_LENGTH,
  COMMUNITY_PASSWORD_MIN_LENGTH,
  communityText as copy,
} from '../../communityScoresConfig';
import { authenticateMCommunity, type MAccountAuthMode } from '../account';
import { M_ACCOUNT_COPY } from '../accountConfig';
import { useOnlineStatus } from '../useOnlineStatus';
import { Button, Input, SegmentedControl } from '../ui';

export interface MAccountAuthFormProps {
  readonly onAuthenticated: (nickname: string, mode: MAccountAuthMode) => void;
  readonly onBusyChange?: (busy: boolean) => void;
  readonly initialMode?: MAccountAuthMode;
}

const AUTH_MODE_OPTIONS = [
  { id: 'login' as const, label: copy.login },
  { id: 'register' as const, label: M_ACCOUNT_COPY.authRegisterModeLabel },
];

/** M 站登录 / 邮箱注册表单，可单独渲染用于测试。 */
export const MAccountAuthForm: React.FC<MAccountAuthFormProps> = ({
  onAuthenticated, onBusyChange, initialMode = 'login',
}) => {
  const [mode, setMode] = useState<MAccountAuthMode>(initialMode);
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const online = useOnlineStatus();
  const locked = useRef(false);
  const idPrefix = useId();
  const identifierId = `${idPrefix}-identifier`;
  const emailId = `${idPrefix}-email`;
  const passwordId = `${idPrefix}-password`;
  const registering = mode === 'register';

  const handleModeChange = (nextMode: string) => {
    if (busy) return;
    const next: MAccountAuthMode = nextMode === 'register' ? 'register' : 'login';
    if (next === mode) return;
    setMessage('');
    setPassword('');
    if (next === 'register' && !email && identifier.includes('@')) setEmail(identifier);
    if (next === 'login' && !identifier && email) setIdentifier(email);
    setMode(next);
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
    onBusyChange?.(true);
    setMessage('');
    let nickname: string | undefined;
    try {
      nickname = await authenticateMCommunity(mode, registering
        ? { email, password }
        : { identifier, password });
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : registering ? copy.registerError : copy.authError,
      );
    } finally {
      locked.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
    if (nickname) {
      setPassword('');
      onAuthenticated(nickname, mode);
    }
  };

  return (
    <div className="m-account-auth">
      <SegmentedControl
        value={mode}
        options={AUTH_MODE_OPTIONS}
        onChange={handleModeChange}
        label={copy.accountAuthModeLabel}
      />
      <form className="m-account-form" onSubmit={event => { void handleSubmit(event); }} aria-busy={busy}>
        <fieldset className="m-account-fields" disabled={busy}>
          {registering ? (
            <div className="m-field">
              <label htmlFor={emailId}>{copy.email}</label>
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
              <span className="m-field-hint">{copy.emailHint}</span>
            </div>
          ) : (
            <div className="m-field">
              <label htmlFor={identifierId}>{copy.loginIdentifier}</label>
              <Input
                id={identifierId}
                required
                autoFocus
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={identifier}
                onChange={event => setIdentifier(event.target.value)}
              />
              <span className="m-field-hint">{copy.loginIdentifierHint}</span>
            </div>
          )}
          <div className="m-field">
            <label htmlFor={passwordId}>{copy.password}</label>
            <Input
              id={passwordId}
              type="password"
              required
              autoComplete={registering ? 'new-password' : 'current-password'}
              minLength={registering ? COMMUNITY_PASSWORD_MIN_LENGTH : undefined}
              title={registering ? copy.passwordHint : undefined}
              value={password}
              onChange={event => setPassword(event.target.value)}
            />
            {registering && <span className="m-field-hint">{copy.passwordHint}</span>}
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
          {busy
            ? (registering ? M_ACCOUNT_COPY.authBusyRegister : M_ACCOUNT_COPY.authBusyLogin)
            : (registering ? copy.createAccount : copy.login)}
        </Button>
        {message && <p className="m-form-error" role="alert">{message}</p>}
      </form>
    </div>
  );
};
