'use client';
/**
 * Konto: Anmelden, Registrieren (Einwilligungen), Profil, Passwortwechsel, Sperrliste, Datenexport, Kontolöschung.
 * Das Passwort wird nur lokal verarbeitet (PBKDF2) und nie gesendet.
 */
import { Download, LogIn, LogOut, Save, Trash2, UserPlus } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { PseudonymSchema, type Visibility } from '@/domain/online/contract';
import { Dialog } from '@/components/ui/Dialog';
import { Segmented } from '@/components/ui/Segmented';
import { toast } from '@/components/ui/toast';
import { useT } from '@/i18n';
import * as account from '@/online/account';
import { loadBlocks, logout } from '@/online/actions';
import { MIN_PASSWORD_LENGTH, passwordStrength } from '@/online/crypto';
import { eventHub } from '@/online/events';
import { useApi, useAsync } from '@/online/hooks';
import { getApi, useOnline } from '@/online/session';
import { AgeVerificationCard } from './AgeVerificationCard';
import { CharCount, RoleBadge, useAction, useDateFormat, useTC, type CommunityText } from './common';
import { go } from './route';
import { UnlockPrompt } from './UnlockPrompt';
import { isFlowMode } from './useServerInfo';

export function AccountView() {
  const me = useOnline((s) => s.me);
  return me ? <AccountManage /> : <AuthForms />;
}

function StrengthHint({ password }: { password: string }) {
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

function PasswordField({ id, label, value, onChange, autoComplete, testId, hint }: { id: string; label: string; value: string; onChange: (v: string) => void; autoComplete: string; testId: string; hint?: ReactNode }) {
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

function AuthForms() {
  const tc = useTC();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  return (
    <section className="card" aria-labelledby="acc-auth">
      <div className="card-head">
        <h2 id="acc-auth">{tc.account.heading}</h2>
        <span className="spacer" />
        <div data-testid="account-mode">
          <Segmented
            label={tc.account.modeLabel}
            value={mode}
            onChange={setMode}
            options={[
              { value: 'login', label: tc.account.login },
              { value: 'register', label: tc.account.register },
            ]}
          />
        </div>
      </div>
      <div className="card-body">{mode === 'login' ? <LoginForm /> : <RegisterForm />}</div>
    </section>
  );
}

function finishLogin(session: account.Session, message: string) {
  const s = useOnline.getState();
  s.setMe(session.me);
  s.setPrivateKey(session.privateKey);
  void loadBlocks();
  toast.success(message);
  go('overview', null, { replace: true });
}

function LoginForm() {
  const tc = useTC();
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
          finishLogin(r.value, tc.account.welcome(r.value.me.user.pseudonym));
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
      </div>
      <p className="small faint">{tc.account.passwordHint}</p>
    </form>
  );
}

function RegisterForm() {
  const tc = useTC();
  const ta = tc.account;
  const api = useApi();
  const id = useId();
  const health = useAsync(api ? () => api.health() : null, [api]);
  const [pseudonym, setPseudonym] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [terms, setTerms] = useState(false);
  const [sensitive, setSensitive] = useState(false);
  const [adult, setAdult] = useState(false);
  const [token, setToken] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [busy, run] = useAction();
  const external = health.data?.ageVerification === 'external';
  const pseudoOk = PseudonymSchema.safeParse(pseudonym).success;
  const pwOk = password.length >= MIN_PASSWORD_LENGTH;
  const match = password === password2;
  const needsCode = health.data?.registration === 'code';
  const valid = pseudoOk && pwOk && match && terms && sensitive && adult && (!external || token.trim().length > 0) && (!needsCode || inviteCode.trim().length > 0);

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
            consents: { terms: true, sensitiveData: true, adult: true },
            ...(token.trim() ? { ageVerificationToken: token.trim() } : {}),
            ...(needsCode ? { registrationCode: inviteCode.trim() } : {}),
          }),
        );
        if (r.ok) {
          setPassword('');
          setPassword2('');
          finishLogin(r.value, ta.registered(r.value.me.user.pseudonym));
        }
      }}
    >
      {health.data?.ageVerification === 'self' && (
        <div className="callout warning small" data-testid="register-age-self">
          {ta.selfModeNote}
        </div>
      )}
      {isFlowMode(health.data?.ageVerification) && (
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
        <label className="check-row wrap">
          <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} data-testid="register-consent-terms" required />
          <span>{ta.consentTerms}</span>
        </label>
        <label className="check-row wrap">
          <input type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} data-testid="register-consent-sensitive" required />
          <span>{ta.consentSensitive}</span>
        </label>
        <label className="check-row wrap">
          <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} data-testid="register-consent-adult" required />
          <span>{ta.consentAdult}</span>
        </label>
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

function planLabel(tc: CommunityText, premium: boolean) {
  return premium ? tc.account.planPremium : tc.account.planFree;
}

function AccountManage() {
  const tc = useTC();
  const ta = tc.account;
  const me = useOnline((s) => s.me)!;
  const unlocked = useOnline((s) => s.privateKey !== null);
  const fmt = useDateFormat();
  const ent = me.entitlements;
  return (
    <div className="stack" data-testid="account-manage">
      <section className="card" aria-labelledby="acc-summary">
        <div className="card-head">
          <h2 id="acc-summary">{ta.summary}</h2>
          <span className="spacer" />
          <button
            type="button"
            className="btn"
            onClick={async () => {
              await logout();
              toast.info(ta.loggedOut);
              go('account', null, { replace: true });
            }}
            data-testid="account-logout"
          >
            <LogOut size={15} /> {ta.logout}
          </button>
        </div>
        <div className="card-body stack">
          <dl className="kv">
            <dt>{ta.pseudonym}</dt>
            <dd data-testid="account-pseudonym">{me.user.pseudonym}</dd>
            <dt>{ta.roleLabel}</dt>
            <dd data-testid="account-role">
              {tc.common.role[me.user.role]} <RoleBadge role={me.user.role} />
            </dd>
            <dt>{ta.plan}</dt>
            <dd data-testid="account-plan">
              {planLabel(tc, ent.premium)}
              {ent.premium && ent.premiumUntil ? ` · ${ta.premiumUntil(fmt(ent.premiumUntil, false))}` : ''}
            </dd>
          </dl>
          <p className="small muted">{ta.since(fmt(me.createdAt, false))}</p>
          <p className="small muted" data-testid="account-limits">
            {ta.limits(ent.limits.cards, ent.limits.ownedGroups, ent.limits.groupMembers)}
          </p>
          {me.suspendedUntil && new Date(me.suspendedUntil) > new Date() && (
            <div className="callout danger small" role="status">
              {ta.suspendedUntil(fmt(me.suspendedUntil))}
            </div>
          )}
          <div>
            <strong className="small">{ta.keysHeading}: </strong>
            <span className="small muted" data-testid="account-keys">
              {unlocked ? ta.keysUnlocked : ta.keysLocked}
            </span>
          </div>
          {!unlocked && <UnlockPrompt compact />}
        </div>
      </section>
      <AgeVerificationCard />
      <ProfileCard />
      <PasswordCard />
      <BlockedCard />
      <ExportCard />
      <DeleteCard />
    </div>
  );
}

function ProfileCard() {
  const tc = useTC();
  const ta = tc.account;
  const me = useOnline((s) => s.me)!;
  const id = useId();
  const [bio, setBio] = useState(me.bio);
  const [visibility, setVisibility] = useState<Visibility>(me.profileVisibility);
  const [busy, run] = useAction();
  return (
    <section className="card" aria-labelledby="acc-profile">
      <div className="card-head">
        <h2 id="acc-profile">{ta.profile}</h2>
      </div>
      <form
        className="card-body stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const api = getApi();
          if (!api) return;
          const r = await run(async () => (await api.updateMe({ bio: bio.trim(), profileVisibility: visibility })) ?? (await api.me()), tc.common.saved);
          if (r.ok) useOnline.getState().setMe(r.value);
        }}
      >
        <div className="field">
          <label className="field-label" htmlFor={`${id}-bio`}>
            {ta.bio}
          </label>
          <textarea id={`${id}-bio`} className="input" rows={4} maxLength={500} value={bio} onChange={(e) => setBio(e.target.value)} data-testid="account-bio" />
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="field-hint small">{ta.bioHint}</span>
            <CharCount value={bio} max={500} />
          </div>
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${id}-vis`}>
            {ta.profileVisibility}
          </label>
          <select id={`${id}-vis`} className="select input" value={visibility} onChange={(e) => setVisibility(e.target.value as Visibility)} data-testid="account-visibility">
            {(['public', 'members', 'private'] as const).map((v) => (
              <option key={v} value={v}>
                {tc.common.visibility[v]}
              </option>
            ))}
          </select>
          <span className="field-hint small">{tc.common.visibilityHint}</span>
        </div>
        <div>
          <button type="submit" className="btn btn-primary" disabled={busy} data-testid="account-save-profile">
            <Save size={15} /> {ta.saveProfile}
          </button>
        </div>
      </form>
    </section>
  );
}

function PasswordCard() {
  const tc = useTC();
  const ta = tc.account;
  const me = useOnline((s) => s.me)!;
  const id = useId();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [next2, setNext2] = useState('');
  const [busy, run] = useAction();
  const valid = current.length > 0 && next.length >= MIN_PASSWORD_LENGTH && next === next2;
  return (
    <section className="card" aria-labelledby="acc-pw">
      <div className="card-head">
        <h2 id="acc-pw">{ta.changePassword}</h2>
      </div>
      <form
        className="card-body stack auth-form"
        data-testid="password-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const api = getApi();
          if (!api || !valid) return;
          const r = await run(async () => {
            await account.changePassword(api, me, current, next);
            return api.me();
          }, ta.passwordChanged);
          if (r.ok) {
            useOnline.getState().setMe(r.value);
            setCurrent('');
            setNext('');
            setNext2('');
          }
        }}
      >
        <input type="text" autoComplete="username" value={me.user.pseudonym} readOnly hidden />
        <PasswordField id={`${id}-c`} label={ta.currentPassword} value={current} onChange={setCurrent} autoComplete="current-password" testId="pw-current" />
        <PasswordField id={`${id}-n`} label={ta.newPassword} value={next} onChange={setNext} autoComplete="new-password" testId="pw-new" hint={<StrengthHint password={next} />} />
        <PasswordField
          id={`${id}-n2`}
          label={ta.newPasswordRepeat}
          value={next2}
          onChange={setNext2}
          autoComplete="new-password"
          testId="pw-new2"
          hint={next2 && next !== next2 ? <span className="small text-danger">{ta.passwordMismatch}</span> : undefined}
        />
        <div>
          <button type="submit" className="btn btn-primary" disabled={busy || !valid} data-testid="pw-submit">
            {busy ? ta.deriving : ta.changePassword}
          </button>
        </div>
      </form>
    </section>
  );
}

function BlockedCard() {
  const tc = useTC();
  const blocked = useOnline((s) => s.blocked);
  const [busy, run] = useAction();
  return (
    <section className="card" aria-labelledby="acc-blocked">
      <div className="card-head">
        <h2 id="acc-blocked">{tc.account.blocked}</h2>
      </div>
      <div className="card-body stack">
        <p className="small muted">{tc.account.blockedHint}</p>
        {blocked.length === 0 ? (
          <p className="small muted">{tc.account.blockedEmpty}</p>
        ) : (
          <ul className="plain-list" data-testid="blocked-list">
            {blocked.map((u) => (
              <li key={u.id} className="row">
                <span>{u.deleted ? tc.common.deletedUser : u.pseudonym}</span>
                <span className="spacer" />
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  data-testid={`unblock-${u.id}`}
                  onClick={async () => {
                    const api = getApi();
                    if (!api) return;
                    const r = await run(() => api.unblock(u.id), tc.user.unblocked(u.pseudonym));
                    if (r.ok) await loadBlocks();
                  }}
                >
                  {tc.common.unblock}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function ExportCard() {
  const tc = useTC();
  const [busy, run] = useAction();
  return (
    <section className="card" aria-labelledby="acc-export">
      <div className="card-head">
        <h2 id="acc-export">{tc.account.exportHeading}</h2>
      </div>
      <div className="card-body stack">
        <p className="small muted">{tc.account.exportText}</p>
        <div>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="account-export"
            onClick={async () => {
              const api = getApi();
              if (!api) return;
              const r = await run(() => api.exportMe(), tc.account.exported);
              if (!r.ok) return;
              // Nur auf ausdrücklichen Wunsch: Datei lokal speichern
              const blob = new Blob([JSON.stringify(r.value, null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `visu-community-export-${new Date().toISOString().slice(0, 10)}.json`;
              document.body.appendChild(a);
              a.click();
              a.remove();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
          >
            <Download size={15} /> {tc.account.exportButton}
          </button>
        </div>
      </div>
    </section>
  );
}

function DeleteCard() {
  const tc = useTC();
  const t = useT();
  const ta = tc.account;
  const me = useOnline((s) => s.me)!;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [password, setPassword] = useState('');
  const [busy, run] = useAction();
  const close = () => {
    setOpen(false);
    setStep(1);
    setPassword('');
  };
  return (
    <section className="card" aria-labelledby="acc-delete">
      <div className="card-head">
        <h2 id="acc-delete">{ta.deleteHeading}</h2>
      </div>
      <div className="card-body stack">
        <p className="small muted">{ta.deleteText}</p>
        <div>
          <button type="button" className="btn btn-danger" onClick={() => setOpen(true)} data-testid="account-delete">
            <Trash2 size={15} /> {ta.deleteButton}
          </button>
        </div>
      </div>
      <Dialog
        open={open}
        onClose={close}
        title={ta.deleteDialogTitle}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={close}>
              {t.common.cancel}
            </button>
            {step === 1 ? (
              <button type="button" className="btn btn-danger" disabled={!password} onClick={() => setStep(2)} data-testid="delete-continue">
                {ta.deleteContinue}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-danger"
                disabled={busy}
                data-testid="delete-final"
                onClick={async () => {
                  const api = getApi();
                  if (!api) return;
                  const r = await run(() => account.deleteAccount(api, me, password), ta.deleted);
                  if (r.ok) {
                    close();
                    eventHub.stop();
                    useOnline.getState().clearSession('loggedOut');
                    go('account', null, { replace: true });
                  } else setStep(1);
                }}
              >
                {busy ? ta.deriving : ta.deleteFinal}
              </button>
            )}
          </>
        }
      >
        <div className="stack" data-testid="delete-dialog">
          <p className="small">{ta.deleteText}</p>
          {step === 1 ? (
            <>
              <input type="text" autoComplete="username" value={me.user.pseudonym} readOnly hidden />
              <PasswordField id={`${id}-pw`} label={ta.deleteStep1} value={password} onChange={setPassword} autoComplete="current-password" testId="delete-password" />
            </>
          ) : (
            <p className="callout danger" role="alert" data-testid="delete-step2">
              {ta.deleteStep2(me.user.pseudonym)}
            </p>
          )}
        </div>
      </Dialog>
    </section>
  );
}

/** Kurzer Hinweis „bitte anmelden“ mit Link zum Konto. */
export function LoginHint() {
  const tc = useTC();
  return (
    <div className="callout info" data-testid="community-login-hint">
      <LogIn size={16} />
      <div className="row" style={{ gap: 8 }}>
        <span>{tc.status.loginNeeded}</span>
        <button type="button" className="btn btn-sm btn-primary" onClick={() => go('account')}>
          {tc.status.toAccount}
        </button>
      </div>
    </div>
  );
}

