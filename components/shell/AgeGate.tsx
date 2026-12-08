'use client';
import { Lock, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useSettings } from '@/state/settings';

/** Erstbesuch: Bestätigung der Volljährigkeit und Datenschutz-Kurzinfo. */
export function AgeGate() {
  const confirm = useSettings((s) => s.confirmAge);
  const [checked, setChecked] = useState(false);
  return (
    <div className="page" style={{ alignItems: 'center', justifyContent: 'center', minHeight: '80dvh' }}>
      <section className="card" style={{ maxWidth: 560 }} aria-labelledby="gate-title">
        <div className="card-body" style={{ gap: 16, padding: 28 }}>
          <div className="row">
            <span className="brand-mark" aria-hidden>
              V
            </span>
            <h1 id="gate-title">Nur für Erwachsene</h1>
          </div>
          <p>
            Diese Anwendung zeigt <strong>synthetische, anatomische Modelle</strong> männlicher Genitalien zur maßgetreuen,
            nicht wertenden Visualisierung. Sie ist ausschließlich für volljährige Personen bestimmt.
          </p>
          <div className="callout info">
            <ShieldCheck size={16} aria-hidden />
            <div>
              <strong>Privat by Design:</strong> Alle Eingaben bleiben auf diesem Gerät (IndexedDB). Es gibt keinen Server, kein
              Tracking und keine automatischen Uploads. Exporte erfolgen nur, wenn du sie selbst auslöst.
            </div>
          </div>
          <div className="callout">
            <Lock size={16} aria-hidden />
            <div className="small">
              Keine medizinische Beratung oder Diagnose. Modelle sind synthetisch und keine Rekonstruktion realer Personen.
            </div>
          </div>
          <label className="switch">
            <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} data-testid="age-checkbox" />
            <span>Ich bin mindestens 18 Jahre alt.</span>
          </label>
          <div className="row">
            <span className="spacer" />
            <button type="button" className="btn btn-primary" disabled={!checked} onClick={confirm} data-testid="age-confirm">
              Weiter zur Anwendung
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
