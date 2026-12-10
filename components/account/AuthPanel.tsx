'use client';
/**
 * Anmelden, Registrieren und „Passwort vergessen?“ (Wiederherstellungsschlüssel) – gemeinsam für die Sperre im
 * Kontomodus, den Dialog aus der Kopfzeile und die Community (Konto). Das Passwort wird nur lokal verarbeitet (PBKDF2)
 * und nie gesendet; der Wiederherstellungsschlüssel wird auf dem Gerät erzeugt und einmal angezeigt.
 */
import { KeyRound, LogIn, UserPlus } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { AGE_DECLARATION_VERSION, ageMatches, isAdult, splitBirthDate } from '@/domain/age/declaration';
import { PseudonymSchema } from '@/domain/online/contract';
import { errorText, useAction, useTC } from '@/components/community/common';
import { isFlowMode, useServerInfo } from '@/components/community/useServerInfo';
import { Segmented } from '@/components/ui/Segmented';
import { toast } from '@/components/ui/toast';
import { useT } from '@/i18n';
import * as account from '@/online/account';
import { ApiError } from '@/online/api';
import { CryptoFailure, MIN_PASSWORD_LENGTH, passwordStrength } from '@/online/crypto';
import { useApi } from '@/online/hooks';
import { useOnline } from '@/online/session';
import { BirthDateFields, checkBirthDate } from '@/components/shell/BirthDateFields';
import { lockMinor, minorLocked } from '@/state/ageLock';
import { useSettings } from '@/state/settings';
import { applySession, type AuthMode, type AuthReason } from './authUi';
import { useAccess } from './useAccess';

export function StrengthHint({ password }: { password: string }) {
  const tc = useTC();
  const s = passwordStrength(password);
  if (!password) return null;
  const cls = s === 'tooShort' || s === 'weak' ? 'danger' : s === 'fair' ? 'warning' : 'success';
  return (
    <span className="small" data-testid="password-strength" data-strength={s}>
      {tc.account.strength.label}: <span className={`badge ${cls}`}>{tc.account.strength[s]}</span>
    </span>
  );
}

export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  testId,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  testId: string;
  hint?: ReactNode;
}) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="input" type="password" autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId} required />
      {hint}
    </div>
  );
}

export interface AuthPanelProps {
  /** Gesteuert (z. B. Dialog mit passendem Titel) oder intern. */
  mode?: AuthMode;
  onModeChange?: (m: AuthMode) => void;
  initialMode?: AuthMode;
  reason?: AuthReason | null;
  /** Nach erfolgreicher Anmeldung/Registrierung/Wiederherstellung. */
  onDone?: (origin: 'login' | 'register' | 'recover') => void;
}

export function AuthPanel({ mode: controlled, onModeChange, initialMode = 'login', reason, onDone }: AuthPanelProps) {
  const t = useT();
  const ta = t.account.panel;
  const [own, setOwn] = useState<AuthMode>(initialMode);
  const mode = controlled ?? own;
  const setMode = (m: AuthMode) => {
    setOwn(m);
    onModeChange?.(m);
  };
  return (
    <div className="auth-panel stack" data-testid="auth-panel" data-mode={mode}>
      {reason && (
        <p className="callout info small" data-testid="auth-reason">
          {ta.reason[reason]}
        </p>
      )}
      {mode !== 'recover' && (
        <div data-testid="account-mode">
          <Segmented
            label={ta.modeLabel}
            full
            value={mode}
            onChange={setMode}
            options={[
              { value: 'login', label: ta.login },
              { value: 'register', label: ta.register },
            ]}
          />
        </div>
      )}
      {mode === 'login' && <LoginForm onDone={onDone} onForgot={() => setMode('recover')} />}
      {mode === 'register' && <RegisterForm onDone={onDone} />}
      {mode === 'recover' && <RecoverForm onDone={onDone} onBack={() => setMode('login')} />}
      {mode === 'login' && (
        <p className="small muted auth-switch">
          {ta.noAccount}{' '}
          <button type="button" className="link-btn" onClick={() => setMode('register')} data-testid="auth-to-register">
            {ta.createFree}
          </button>
        </p>
      )}
      {mode === 'register' && (
        <p className="small muted auth-switch">
          {ta.haveAccount}{' '}
          <button type="button" className="link-btn" onClick={() => setMode('login')} data-testid="auth-to-login">
            {ta.login}
          </button>
        </p>
      )}
    </div>
  );
}

function LoginForm({ onDone, onForgot }: { onDone: AuthPanelProps['onDone']; onForgot: () => void }) {
  const tc = useTC();
  const ta = useT().account.panel;
  const api = useApi();
  const id = useId();
  const [pseudonym, setPseudonym] = useState('');
  const [password, setPassword] = useState('');
  const [busy, run] = useAction();
  return (
    <form
      className="stack auth-form"
      data-testid="community-login-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!api) return;
        const name = pseudonym.trim();
        const r = await run(() => account.login(api, name, password));
        if (r.ok) {
          setPassword('');
          applySession(r.value, 'login');
          toast.success(tc.account.welcome(r.value.me.user.pseudonym));
          onDone?.('login');
        }
      }}
    >
      <div className="field">
        <label className="field-label" htmlFor={`${id}-p`}>
          {tc.account.pseudonym}
        </label>
        <input id={`${id}-p`} className="input" autoComplete="username" value={pseudonym} onChange={(e) => setPseudonym(e.target.value)} maxLength={24} data-testid="login-pseudonym" required />
      </div>
      <PasswordField id={`${id}-pw`} label={tc.account.password} value={password} onChange={setPassword} autoComplete="current-password" testId="login-password" />
      <div className="row">
        <button type="submit" className="btn btn-primary" disabled={busy || !pseudonym.trim() || !password} data-testid="login-submit">
          <LogIn size={15} /> {busy ? tc.account.deriving : tc.account.submitLogin}
        </button>
        <span className="spacer" />
        <button type="button" className="link-btn small" onClick={onForgot} data-testid="login-forgot">
          {ta.forgot}
        </button>
      </div>
    </form>
  );
}

function RegisterForm({ onDone }: { onDone: AuthPanelProps['onDone'] }) {
  const tc = useTC();
  const ta = tc.account;
  const tp = useT().account.panel;
  const api = useApi();
  const id = useId();
  const health = useServerInfo();
  const { accountMode } = useAccess();
  // Kontomodus ohne Einstellungs-Schalter: die Einwilligung zur Verbindung gibt es hier
  const noConsentYet = useOnline((s) => s.consentAt === null);
  const needsOnlineConsent = accountMode && noConsentYet;
  const [pseudonym, setPseudonym] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [terms, setTerms] = useState(false);
  const [sensitive, setSensitive] = useState(false);
  const [adult, setAdult] = useState(false);
  // Geburtsdatum aus der Altersabfrage vorausfüllen (bleibt auf dem Gerät; übertragen wird nur die Versicherung)
  const [birth, setBirth] = useState(() => splitBirthDate(useSettings.getState().birthDate));
  const birthParsed = checkBirthDate(birth);
  const birthAdult = birthParsed.ok && isAdult(birthParsed.iso);
  // Zweite Stufe: „Wie alt bist du?“ muss zum Geburtsdatum passen
  const [ageYears, setAgeYears] = useState('');
  const ageOk = birthParsed.ok ? ageMatches(birthParsed.iso, ageYears) : null;
  const [minorLock, setMinorLock] = useState(() => minorLocked());
  const birthMinor = birthParsed.ok && !birthAdult;
  if (birthMinor && !minorLock) {
    lockMinor();
    setMinorLock(true);
  }
  const [online, setOnline] = useState(false);
  const [token, setToken] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [busy, run] = useAction();
  const external = health?.ageVerification === 'external';
  const pseudoOk = PseudonymSchema.safeParse(pseudonym).success;
  const pwOk = password.length >= MIN_PASSWORD_LENGTH;
  const match = password === password2;
  const needsCode = health?.registration === 'code';
  const valid =
    pseudoOk &&
    pwOk &&
    match &&
    terms &&
    sensitive &&
    adult &&
    birthAdult &&
    ageOk === true &&
    !minorLock &&
    (!needsOnlineConsent || online) &&
    (!external || token.trim().length > 0) &&
    (!needsCode || inviteCode.trim().length > 0);

  return (
    <form
      className="stack auth-form"
      data-testid="community-register-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!api || !valid) return;
        const name = pseudonym.trim();
        const r = await run(() =>
          account.register(api, {
            pseudonym: name,
            password,
            consents: { terms: true, sensitiveData: true, adult: true, ageDeclaration: AGE_DECLARATION_VERSION },
            ...(token.trim() ? { ageVerificationToken: token.trim() } : {}),
            ...(needsCode ? { registrationCode: inviteCode.trim() } : {}),
          }),
        );
        if (r.ok) {
          setPassword('');
          setPassword2('');
          if (birthParsed.ok) useSettings.setState({ birthDate: birthParsed.iso });
          if (needsOnlineConsent) useOnline.setState({ consentAt: new Date().toISOString() });
          applySession(r.value, 'register');
          toast.success(ta.registered(r.value.me.user.pseudonym));
          onDone?.('register');
        }
      }}
    >
      <p className="small muted">{tp.registerIntro}</p>
      {isFlowMode(health?.ageVerification) && (
        <div className="callout info small" data-testid="register-age-flow">
          {tc.verification.age.afterRegister}
        </div>
      )}
      <div className="field">
        <label className="field-label" htmlFor={`${id}-p`}>
          {ta.pseudonym}
        </label>
        <input
          id={`${id}-p`}
          className="input"
          autoComplete="username"
          value={pseudonym}
          onChange={(e) => setPseudonym(e.target.value)}
          maxLength={24}
          aria-invalid={pseudonym.length > 0 && !pseudoOk}
          aria-describedby={`${id}-ph`}
          data-testid="register-pseudonym"
          required
        />
        <span id={`${id}-ph`} className={`field-hint small${pseudonym.length > 0 && !pseudoOk ? ' text-danger' : ''}`}>
          {pseudonym.length > 0 && !pseudoOk ? `${ta.pseudonymInvalid} ` : ''}
          {ta.pseudonymHint}
        </span>
      </div>
      <PasswordField
        id={`${id}-pw`}
        label={ta.password}
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        testId="register-password"
        hint={
          <div className="row" style={{ gap: 8 }}>
            <StrengthHint password={password} />
            {password && !pwOk && <span className="small text-danger">{ta.passwordTooShort(MIN_PASSWORD_LENGTH)}</span>}
          </div>
        }
      />
      <PasswordField
        id={`${id}-pw2`}
        label={ta.passwordRepeat}
        value={password2}
        onChange={setPassword2}
        autoComplete="new-password"
        testId="register-password2"
        hint={password2 && !match ? <span className="small text-danger">{ta.passwordMismatch}</span> : undefined}
      />
      <p className="small faint">{ta.passwordHint}</p>
      <fieldset className="consents">
        <legend className="field-label">{ta.consentsHeading}</legend>
        <BirthDateFields value={birth} onChange={setBirth} testIdPrefix="register-birth" hint={ta.birthHint} />
        {(birthMinor || minorLock) && (
          <p className="field-msg warning small" role="alert" style={{ margin: 0 }} data-testid="register-birth-minor">
            {ta.birthMinor}
          </p>
        )}
        <div className="field" style={{ maxWidth: '16rem' }}>
          <label className="field-label" htmlFor={`${id}-age-years`}>
            {ta.ageYears}
          </label>
          <input
            id={`${id}-age-years`}
            className="input"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={3}
            autoComplete="off"
            value={ageYears}
            aria-invalid={ageOk === false ? true : undefined}
            onChange={(e) => setAgeYears(e.target.value.replace(/[^0-9]/g, ''))}
            data-testid="register-age-years"
          />
          {ageOk === false && !birthMinor && (
            <span className="field-msg warning small" role="alert" data-testid="register-age-mismatch">
              {ta.ageMismatch}
            </span>
          )}
        </div>
        <label className="check-row wrap">
          <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} data-testid="register-consent-adult" required />
          <span>{ta.consentAdult}</span>
        </label>
        <label className="check-row wrap">
          <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} data-testid="register-consent-terms" required />
          <span>{ta.consentTerms}</span>
        </label>
        <label className="check-row wrap">
          <input type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} data-testid="register-consent-sensitive" required />
          <span>{ta.consentSensitive}</span>
        </label>
        {needsOnlineConsent && (
          <label className="check-row wrap">
            <input type="checkbox" checked={online} onChange={(e) => setOnline(e.target.checked)} data-testid="register-consent-online" required />
            <span>{tp.onlineConsent}</span>
          </label>
        )}
      </fieldset>
      {needsCode && (
        <div className="field">
          <label className="field-label" htmlFor={`${id}-code`}>
            {ta.inviteCode}
          </label>
          <input id={`${id}-code`} className="input" autoComplete="off" maxLength={128} value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} data-testid="register-invite-code" />
          <span className="field-hint small">{ta.inviteCodeHint}</span>
        </div>
      )}
      {external && (
        <div className="field">
          <label className="field-label" htmlFor={`${id}-tok`}>
            {ta.ageToken}
          </label>
          <textarea id={`${id}-tok`} className="input" rows={3} maxLength={2048} value={token} onChange={(e) => setToken(e.target.value)} data-testid="register-age-token" />
          <span className="field-hint small">{ta.ageTokenHint}</span>
        </div>
      )}
      <div className="row">
        <button type="submit" className="btn btn-primary" disabled={busy || !valid} data-testid="register-submit">
          <UserPlus size={15} /> {busy ? ta.deriving : ta.submitRegister}
        </button>
      </div>
    </form>
  );
}

function RecoverForm({ onDone, onBack }: { onDone: AuthPanelProps['onDone']; onBack: () => void }) {
  const t = useT();
  const tc = t.community;
  const tr = t.account.recover;
  const api = useApi();
  const id = useId();
  const [pseudonym, setPseudonym] = useState('');
  const [key, setKey] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pwOk = password.length >= MIN_PASSWORD_LENGTH;
  const match = password === password2;
  const valid = pseudonym.trim().length >= 3 && key.trim().length > 0 && pwOk && match;
  return (
    <form
      className="stack auth-form"
      data-testid="recover-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!api || !valid) return;
        setBusy(true);
        setError(null);
        try {
          const session = await account.recoverAccount(api, pseudonym.trim(), key, password);
          setKey('');
          setPassword('');
          setPassword2('');
          applySession(session, 'recover');
          toast.success(tr.done);
          onDone?.('recover');
        } catch (err) {
          const msg =
            err instanceof CryptoFailure && err.code === 'invalid_input'
              ? tr.invalidKey
              : err instanceof ApiError && (err.code === 'unauthorized' || err.code === 'bad_request')
                ? tr.wrongKey
                : errorText(tc, err);
          setError(msg);
          toast.error(msg);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="row" style={{ gap: 8 }}>
        <KeyRound size={16} aria-hidden />
        <strong>{tr.heading}</strong>
      </div>
      <p className="small muted">{tr.intro}</p>
      <div className="field">
        <label className="field-label" htmlFor={`${id}-p`}>
          {tc.account.pseudonym}
        </label>
        <input id={`${id}-p`} className="input" autoComplete="username" value={pseudonym} onChange={(e) => setPseudonym(e.target.value)} maxLength={24} data-testid="recover-pseudonym" required />
      </div>
      <div className="field">
        <label className="field-label" htmlFor={`${id}-k`}>
          {tr.key}
        </label>
        <input
          id={`${id}-k`}
          className="input mono"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder={tr.keyPlaceholder}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          maxLength={64}
          aria-describedby={`${id}-kh`}
          data-testid="recover-key"
          required
        />
        <span id={`${id}-kh`} className="field-hint small">
          {tr.keyHint}
        </span>
      </div>
      <PasswordField
        id={`${id}-pw`}
        label={tr.newPassword}
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        testId="recover-password"
        hint={
          <div className="row" style={{ gap: 8 }}>
            <StrengthHint password={password} />
            {password && !pwOk && <span className="small text-danger">{tc.account.passwordTooShort(MIN_PASSWORD_LENGTH)}</span>}
          </div>
        }
      />
      <PasswordField
        id={`${id}-pw2`}
        label={tr.newPasswordRepeat}
        value={password2}
        onChange={setPassword2}
        autoComplete="new-password"
        testId="recover-password2"
        hint={password2 && !match ? <span className="small text-danger">{tc.account.passwordMismatch}</span> : undefined}
      />
      {error && (
        <p className="callout danger small" role="alert" data-testid="recover-error">
          {error}
        </p>
      )}
      <p className="small faint">{tr.noKey}</p>
      <div className="row">
        <button type="submit" className="btn btn-primary" disabled={busy || !valid} data-testid="recover-submit">
          <KeyRound size={15} /> {busy ? tc.account.deriving : tr.submit}
        </button>
        <span className="spacer" />
        <button type="button" className="link-btn small" onClick={onBack} data-testid="recover-back">
          {t.account.panel.haveAccount} {t.account.panel.login}
        </button>
      </div>
    </form>
  );
}
