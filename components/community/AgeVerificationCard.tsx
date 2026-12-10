'use client';
/**
 * Altersbestätigung (ADR-0019): Status im Konto und ein klarer Knopf „Alter bestätigen“. Die Prüfung selbst läuft
 * beim Altersprüfdienst (z. B. Selfie-Altersschätzung, ersatzweise Online-Ausweis); gespeichert werden nur Ergebnis,
 * Datum und Dienst. Nach dem Rücksprung meldet `useAgeReturn` das Ergebnis.
 */
import { AlertTriangle, BadgeCheck, ShieldCheck } from 'lucide-react';
import { useEffect } from 'react';
import { AGE_RESULT_PARAM, AgeResultSchema } from '@/domain/online/contract';
import { toast } from '@/components/ui/toast';
import { refreshSession } from '@/online/actions';
import { ApiError } from '@/online/api';
import { getApi, useOnline } from '@/online/session';
import { useAction, useDateFormat, useTC } from './common';
import { go } from './route';
import { isFlowMode, useServerInfo } from './useServerInfo';

/** Ergebnis des Rücksprungs vom Altersprüfdienst (`?age=…`) einmal melden und aus der Adresse entfernen. */
export function useAgeReturn(): void {
  const result = useTC().verification.age.result;
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (!sp.has(AGE_RESULT_PARAM)) return;
    const r = AgeResultSchema.safeParse(sp.get(AGE_RESULT_PARAM));
    sp.delete(AGE_RESULT_PARAM);
    const q = sp.toString();
    window.history.replaceState(window.history.state, '', window.location.pathname + (q ? `?${q}` : ''));
    if (!r.success) return;
    if (r.data === 'ok') toast.success(result.ok);
    else if (r.data === 'cancelled') toast.info(result.cancelled);
    else toast.error(result[r.data]);
    void refreshSession();
  }, [result]);
}

/** Startadresse des Dienstes prüfen: nur http/https (nie z. B. `javascript:` von einem manipulierten Server). */
function checkedUrl(url: string): string {
  let u: URL;
  try {
    u = new URL(url, window.location.href);
  } catch {
    throw new ApiError('invalid_response', 0);
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new ApiError('invalid_response', 0);
  return u.toString();
}

export function AgeVerificationCard() {
  const tc = useTC();
  const ta = tc.verification.age;
  const me = useOnline((s) => s.me);
  const info = useServerInfo();
  const fmt = useDateFormat();
  const [busy, run] = useAction();
  if (!me) return null;
  const age = me.age;
  const mode = info?.ageVerification;
  return (
    <section className="card" aria-labelledby="acc-age" data-testid="age-card">
      <div className="card-head">
        <h2 id="acc-age">{ta.heading}</h2>
      </div>
      <div className="card-body stack">
        {age?.verified ? (
          <p className="row small" style={{ gap: 6 }} data-testid="age-status" data-verified="true">
            <BadgeCheck size={16} className="text-success" aria-hidden /> {ta.verified(age.verifiedAt ? fmt(age.verifiedAt, false) : '–', age.method ?? '–')}
          </p>
        ) : isFlowMode(mode) ? (
          <div className="stack" style={{ gap: 8 }} data-testid="age-status" data-verified="false">
            {mode === 'mock' && (
              <div className="callout warning small">
                <AlertTriangle size={16} /> <span>{ta.mock}</span>
              </div>
            )}
            <div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                data-testid="age-start"
                onClick={async () => {
                  const api = getApi();
                  if (!api) return;
                  const r = await run(async () => checkedUrl((await api.ageStart()).url));
                  if (!r.ok) return;
                  toast.info(ta.redirecting);
                  window.location.assign(r.value);
                }}
              >
                <ShieldCheck size={15} /> {ta.button}
              </button>
            </div>
            <p className="small muted" data-testid="age-explain">
              {ta.explain}
            </p>
          </div>
        ) : (
          <p className="small muted" data-testid="age-status" data-verified="false">
            {mode === 'self' ? ta.selfMode : ta.notOffered}
          </p>
        )}
      </div>
    </section>
  );
}

/** Hinweis oben in der Community, solange der Server die Altersbestätigung verlangt und sie fehlt. */
export function AgeRequiredNotice() {
  const tc = useTC();
  const me = useOnline((s) => s.me);
  const info = useServerInfo();
  if (!me || me.age?.verified !== false || !isFlowMode(info?.ageVerification) || info?.ageGate !== 'all') return null;
  return (
    <div className="callout warning" role="status" data-testid="community-age-required">
      <ShieldCheck size={16} />
      <div className="row" style={{ gap: 8 }}>
        <span>{tc.verification.age.required}</span>
        <button type="button" className="btn btn-sm btn-primary" onClick={() => go('account')}>
          {tc.verification.age.toAccount}
        </button>
      </div>
    </div>
  );
}
