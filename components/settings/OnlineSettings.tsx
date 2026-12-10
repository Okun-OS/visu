'use client';
/**
 * Einstellungen → „Online-Funktionen (optional)“: Erklärung, Server-Adresse (https, Ausnahme localhost),
 * Einwilligung, Verbindungsprüfung mit Modus der Altersverifikation, Ein-/Ausschalten.
 * Ausschalten entfernt nur den lokalen Online-Zustand – nicht die Daten auf dem Server.
 *
 * Gehostet (App und Server unter einer Adresse, `NEXT_PUBLIC_VISU_SAME_ORIGIN=1`): kein Schalter und keine Adresse –
 * die App ist immer mit ihrem Server verbunden; die Einwilligungen gibt es bei der Registrierung.
 */
import { AlertTriangle, CheckCircle2, Globe, LogIn, PlugZap, ShieldCheck, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useId, useState } from 'react';
import { useAuthUi } from '@/components/account/authUi';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import { Dialog } from '@/components/ui/Dialog';
import { Switch } from '@/components/ui/Switch';
import { toast } from '@/components/ui/toast';
import { useLocale, useT } from '@/i18n';
import { formatDate } from '@/i18n/format';
import { disableOnline } from '@/online/actions';
import { createApi } from '@/online/api';
import type { Health } from '@/online/responses';
import { HOSTED } from '@/online/serverInfo';
import { useOnline } from '@/online/session';
import { normalizeServerUrl } from '@/online/url';

const PRODUCTION = process.env.NODE_ENV === 'production';

type Check = { state: 'idle' } | { state: 'checking' } | { state: 'ok'; health: Health } | { state: 'failed' };

export function OnlineSettings() {
  return HOSTED ? <HostedOnline /> : <ManualOnlineSettings />;
}

/** Gehostete App: Hinweis auf die feste Verbindung und den Anmeldestatus. */
function HostedOnline() {
  const t = useT();
  const th = t.account.hosted;
  const me = useOnline((s) => s.me);
  const serverUrl = useOnline((s) => s.serverUrl);
  const openAuth = useAuthUi((s) => s.openAuth);
  return (
    <section className="card" aria-labelledby="s-online" id="online" data-testid="online-settings">
      <div className="card-head">
        <h2 id="s-online">{th.heading}</h2>
      </div>
      <div className="card-body stack">
        <p className="small">{th.text(serverUrl || window.location.origin)}</p>
        <p className="small muted" data-testid="online-hosted-status">
          {me ? th.loggedIn(me.user.pseudonym) : th.loggedOut}
        </p>
        <div>
          {me ? (
            <Link href="/community/?view=account" className="btn">
              <UserRound size={15} aria-hidden /> {th.toAccount}
            </Link>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => openAuth('login')}>
              <LogIn size={15} aria-hidden /> {t.account.topbar.login}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function ManualOnlineSettings() {
  const t = useT();
  const ts = t.settings.online;
  const locale = useLocale();
  const id = useId();
  const enabled = useOnline((s) => s.enabled);
  const serverUrl = useOnline((s) => s.serverUrl);
  const consentAt = useOnline((s) => s.consentAt);
  const [input, setInput] = useState(serverUrl);
  const [touched, setTouched] = useState(false);
  const [consent, setConsent] = useState(false);
  const [check, setCheck] = useState<Check>({ state: 'idle' });
  const [confirmOff, setConfirmOff] = useState(false);
  const normalized = normalizeServerUrl(enabled ? serverUrl : input, { production: PRODUCTION });
  const problem = !normalized.ok && touched && !enabled ? ts.urlProblems[normalized.problem] : null;

  const runCheck = async () => {
    if (!normalized.ok) {
      setTouched(true);
      return;
    }
    setCheck({ state: 'checking' });
    try {
      const health = await createApi({ serverUrl: normalized.url }).health();
      setCheck({ state: 'ok', health });
    } catch {
      setCheck({ state: 'failed' });
    }
  };

  return (
    <section className="card" aria-labelledby="s-online" id="online" data-testid="online-settings">
      <div className="card-head">
        <h2 id="s-online">{ts.heading}</h2>
      </div>
      <div className="card-body stack">
        <p className="small">{ts.intro}</p>
        <div className="callout info">
          <ShieldCheck size={16} />
          <div className="small stack" style={{ gap: 4 }}>
            <strong>{ts.sentHeading}</strong>
            <ul className="tight-list" data-testid="online-what-is-sent">
              <li>{ts.sentOnly}</li>
              <li>{ts.sentLocal}</li>
              <li>{ts.sentPassword}</li>
              <li>{ts.sentDm}</li>
              <li>{ts.sentPublic}</li>
              <li>{ts.sentNoImages}</li>
            </ul>
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor={`${id}-url`}>
            {ts.serverUrl}
          </label>
          <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
            <input
              id={`${id}-url`}
              className="input"
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://"
              value={enabled ? serverUrl : input}
              readOnly={enabled}
              aria-invalid={problem !== null}
              aria-describedby={`${id}-url-hint`}
              onChange={(e) => {
                setInput(e.target.value);
                setCheck({ state: 'idle' });
                setConsent(false);
              }}
              onBlur={() => setTouched(true)}
              data-testid="online-server-url"
            />
            <button type="button" className="btn" onClick={runCheck} disabled={check.state === 'checking'} data-testid="online-health-check">
              <PlugZap size={15} /> {check.state === 'checking' ? ts.checking : ts.check}
            </button>
          </div>
          <span id={`${id}-url-hint`} className={`field-hint small${problem ? ' text-danger' : ''}`} data-testid="online-url-hint">
            {problem ?? (enabled ? ts.changeUrlHint : ts.serverUrlHint)}
          </span>
        </div>

        {check.state === 'ok' && (
          <div className="stack" style={{ gap: 6 }} data-testid="online-health-status" data-age-verification={check.health.ageVerification}>
            <p className="small row" style={{ gap: 6 }}>
              <CheckCircle2 size={14} className="text-success" aria-hidden /> {ts.reachable}
              {check.health.version ? ` ${ts.version(check.health.version)}` : ''}
            </p>
            {check.health.ageVerification === 'mock' ? (
              <div className="callout warning" role="status" data-testid="online-age-self-warning">
                <AlertTriangle size={16} />
                <div className="small">
                  <strong>{ts.ageMock}</strong> – {ts.ageMockText}
                </div>
              </div>
            ) : check.health.ageVerification === 'self' ? (
              <div className="callout info" role="status" data-testid="online-age-self-info">
                <div className="small">
                  <strong>{ts.ageSelf}</strong> – {ts.ageSelfText}
                </div>
              </div>
            ) : (
              <p className="small muted">{ts.ageExternal}</p>
            )}
          </div>
        )}
        {check.state === 'failed' && (
          <div className="callout danger small" role="alert" data-testid="online-health-failed">
            {ts.unreachable}
          </div>
        )}

        {enabled ? (
          <div className="stack" style={{ gap: 8 }}>
            <Switch label={ts.enable} checked onChange={() => setConfirmOff(true)} />
            <p className="small muted" data-testid="online-active-since">
              <Globe size={13} aria-hidden /> {ts.activeSince(consentAt ? formatDate(consentAt, LOCALE_TAG[locale], true) : '–')}
            </p>
            <div>
              <Link href="/community/" className="btn btn-primary" data-testid="online-to-community">
                {ts.toCommunity}
              </Link>
            </div>
          </div>
        ) : (
          <div className="stack" style={{ gap: 8 }}>
            <label className="check-row wrap">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="online-consent" />
              <span>{ts.consent}</span>
            </label>
            <div data-testid="online-enable">
              <Switch
                label={ts.enable}
                checked={false}
                disabled={!normalized.ok || !consent}
                onChange={(v) => {
                  if (!v) return;
                  if (!normalized.ok) {
                    setTouched(true);
                    return;
                  }
                  if (!consent) return;
                  useOnline.getState().enable(normalized.url);
                  setConsent(false);
                  toast.success(ts.enabledToast);
                }}
              />
            </div>
          </div>
        )}
      </div>

      <Dialog
        open={confirmOff}
        onClose={() => setConfirmOff(false)}
        title={ts.disableTitle}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmOff(false)}>
              {t.common.cancel}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              data-testid="online-disable-confirm"
              onClick={async () => {
                await disableOnline();
                setConfirmOff(false);
                setInput('');
                setCheck({ state: 'idle' });
                toast.info(ts.disabledToast);
              }}
            >
              {ts.disableConfirm}
            </button>
          </>
        }
      >
        <div className="stack">
          <p>{ts.disableText}</p>
          <p className="small muted">{ts.deleteHint}</p>
        </div>
      </Dialog>
    </section>
  );
}
