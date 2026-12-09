'use client';
/** „Nachrichten entsperren“: privaten Schlüssel nach dem Neuladen mit dem Passwort entsiegeln (nur im Arbeitsspeicher). */
import { KeyRound } from 'lucide-react';
import { useId, useState } from 'react';
import { unlock } from '@/online/account';
import { useOnline } from '@/online/session';
import { useAction, useTC } from './common';

export function UnlockPrompt({ compact }: { compact?: boolean }) {
  const tc = useTC();
  const me = useOnline((s) => s.me);
  const [password, setPassword] = useState('');
  const [busy, run] = useAction();
  const id = useId();
  if (!me) return null;
  return (
    <form
      className={`callout info unlock${compact ? ' compact' : ''}`}
      data-testid="unlock-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run(() => unlock(me, password), tc.unlock.done);
        if (r.ok) {
          useOnline.getState().setPrivateKey(r.value);
          setPassword('');
        }
      }}
    >
      <KeyRound size={16} />
      <div className="stack" style={{ gap: 8, flex: 1 }}>
        <strong>{tc.unlock.heading}</strong>
        {!compact && <p className="small">{tc.unlock.text}</p>}
        <div className="row" style={{ gap: 8 }}>
          <label className="sr-only" htmlFor={id}>
            {tc.unlock.password}
          </label>
          {/* Verstecktes Benutzerfeld für Passwortmanager */}
          <input type="text" autoComplete="username" value={me.user.pseudonym} readOnly hidden />
          <input
            id={id}
            className="input"
            type="password"
            autoComplete="current-password"
            placeholder={tc.unlock.password}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{ maxWidth: 280 }}
            data-testid="unlock-password"
            required
          />
          <button type="submit" className="btn btn-primary" disabled={busy || !password} data-testid="unlock-submit">
            {busy ? tc.account.deriving : tc.unlock.submit}
          </button>
        </div>
      </div>
    </form>
  );
}
