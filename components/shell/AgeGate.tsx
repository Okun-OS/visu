'use client';
import { Lock, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { isAdult } from '@/domain/age/declaration';
import { useT } from '@/i18n';
import { lockMinor, minorLocked } from '@/state/ageLock';
import { useSettings } from '@/state/settings';
import { BirthDateFields, checkBirthDate, EMPTY_BIRTH_DATE } from './BirthDateFields';
import { LanguageSelect } from './PageHeader';

/**
 * Erstbesuch: Selbstauskunft mit Geburtsdatum und Versicherung (ADR-0019, Ergänzung), Datenschutz-Kurzinfo, Sprache.
 * Das Geburtsdatum bleibt auf dem Gerät (für die Registrierung vorausgefüllt); es ist keine Altersverifikation.
 */
export function AgeGate() {
  const confirm = useSettings((s) => s.confirmAge);
  const [birth, setBirth] = useState(EMPTY_BIRTH_DATE);
  const [checked, setChecked] = useState(false);
  // Wird erst nach der Hydrierung gerendert (AppShell) – localStorage ist dann verfügbar
  const [minor, setMinor] = useState(() => minorLocked());
  const t = useT();
  const parsed = checkBirthDate(birth);
  const ready = parsed.ok && checked;
  const submit = () => {
    if (!parsed.ok || !checked) return;
    if (!isAdult(parsed.iso)) {
      setMinor(true);
      lockMinor();
      return;
    }
    confirm(parsed.iso);
  };
  return (
    <div className="page" style={{ alignItems: 'center', justifyContent: 'center', minHeight: '80dvh' }}>
      <section className="card" style={{ maxWidth: 560 }} aria-labelledby="gate-title">
        <div className="card-body" style={{ gap: 16, padding: 28 }}>
          <div className="row">
            <span className="brand-mark" aria-hidden>
              V
            </span>
            <h1 id="gate-title">{t.ageGate.title}</h1>
            <span className="spacer" />
            <LanguageSelect />
          </div>
          <p>
            {t.ageGate.intro1}
            <strong>{t.ageGate.introStrong}</strong>
            {t.ageGate.intro2}
          </p>
          <div className="callout info">
            <ShieldCheck size={16} aria-hidden />
            <div>
              <strong>{t.ageGate.privacyStrong}</strong>
              {t.ageGate.privacy}
            </div>
          </div>
          <div className="callout">
            <Lock size={16} aria-hidden />
            <div className="small">{t.ageGate.noMedical}</div>
          </div>
          {minor ? (
            <div className="callout warning" role="alert" data-testid="age-minor">
              <div>
                <strong>{t.ageGate.minorTitle}</strong>
                <p style={{ margin: '4px 0 0' }}>{t.ageGate.minorText}</p>
              </div>
            </div>
          ) : (
            <form
              className="stack"
              style={{ gap: 14 }}
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <BirthDateFields value={birth} onChange={setBirth} testIdPrefix="age-birth" hint={t.ageGate.birthHint} />
              <label className="check-row wrap">
                <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} data-testid="age-checkbox" />
                <span>{t.ageGate.declare}</span>
              </label>
              <div className="row">
                <span className="spacer" />
                <button type="submit" className="btn btn-primary" disabled={!ready} data-testid="age-confirm">
                  {t.ageGate.continue}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
