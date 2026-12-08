'use client';
import { Lock, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useT } from '@/i18n';
import { useSettings } from '@/state/settings';
import { LanguageSelect } from './PageHeader';

/** Erstbesuch: Bestätigung der Volljährigkeit und Datenschutz-Kurzinfo (Sprache wählbar). */
export function AgeGate() {
  const confirm = useSettings((s) => s.confirmAge);
  const [checked, setChecked] = useState(false);
  const t = useT();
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
          <label className="switch">
            <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} data-testid="age-checkbox" />
            <span>{t.ageGate.confirm18}</span>
          </label>
          <div className="row">
            <span className="spacer" />
            <button type="button" className="btn btn-primary" disabled={!checked} onClick={confirm} data-testid="age-confirm">
              {t.ageGate.continue}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
