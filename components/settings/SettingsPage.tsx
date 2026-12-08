'use client';
import { Database, Lock, ShieldCheck, Trash2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { PageHeader } from '@/components/shell/PageHeader';
import { Dialog } from '@/components/ui/Dialog';
import { Segmented } from '@/components/ui/Segmented';
import { Switch } from '@/components/ui/Switch';
import { toast } from '@/components/ui/toast';
import { DataTransfer } from '@/components/data/DataTransfer';
import { useEditor } from '@/state/editor';
import { useSettings } from '@/state/settings';
import { deleteAllLocalData } from '@/storage/backup';
import { getDb } from '@/storage/db';
import { CalibrationTool } from './CalibrationTool';

function useCounts() {
  return useLiveQuery(async () => {
    const db = getDb();
    return {
      profiles: await db.profiles.count(),
      comparisons: await db.comparisons.count(),
      competitions: await db.competitions.count(),
      entries: await db.entries.count(),
      calibrations: await db.calibrations.count(),
      history: await db.history.count(),
    };
  }, []);
}

export function SettingsPage() {
  const s = useSettings();
  const counts = useCounts();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  return (
    <>
      <PageHeader title="Settings" subtitle="Einheiten, Darstellung, Kalibrierung, Datenschutz und Daten" />
      <div className="page settings">
        <section className="card" aria-labelledby="s-display">
          <div className="card-head">
            <h2 id="s-display">Einheiten & Darstellung</h2>
          </div>
          <div className="card-body">
            <div className="setting-row">
              <span>Einheitensystem</span>
              <Segmented
                label="Einheitensystem"
                value={s.unitSystem}
                onChange={s.setUnitSystem}
                options={[
                  { value: 'metric', label: 'Metrisch (cm, ml)' },
                  { value: 'imperial', label: 'Imperial (inch, in³)' },
                ]}
              />
            </div>
            <p className="small faint">Intern wird immer in Millimetern gespeichert. Ein Wechsel ändert nur die Anzeige, nie die Werte.</p>
            <div className="setting-row">
              <span>Farbschema</span>
              <Segmented
                label="Farbschema"
                value={s.theme}
                onChange={s.setTheme}
                options={[
                  { value: 'system', label: 'System' },
                  { value: 'dark', label: 'Dunkel' },
                  { value: 'light', label: 'Hell' },
                ]}
              />
            </div>
            <div className="setting-row">
              <span>Standard-Darstellung</span>
              <Segmented
                label="Darstellungsmodus"
                value={s.displayMode}
                onChange={s.setDisplayMode}
                options={[
                  { value: 'realistic', label: 'Realistisch' },
                  { value: 'medical', label: 'Medizinisch' },
                ]}
              />
            </div>
            <div className="row" style={{ gap: 20 }}>
              <Switch label="Raster" checked={s.showGrid} onChange={() => s.toggle('showGrid')} />
              <Switch label="Maßlinien" checked={s.showDimensions} onChange={() => s.toggle('showDimensions')} />
              <Switch label="Mittellinie" checked={s.showCenterline} onChange={() => s.toggle('showCenterline')} />
            </div>
            <div className="row" style={{ gap: 20 }}>
              <Switch label="Körperkontext im Studio" checked={s.showBodyContext} onChange={() => s.toggle('showBodyContext')} />
              <Switch label="Hohe Darstellungsqualität (Umgebungsverdeckung)" checked={s.highQuality} onChange={() => s.toggle('highQuality')} />
            </div>
          </div>
        </section>

        <section className="card" aria-labelledby="s-calib">
          <div className="card-head">
            <h2 id="s-calib">Bildschirmkalibrierung (1:1)</h2>
          </div>
          <div className="card-body">
            <CalibrationTool />
          </div>
        </section>

        <section className="card" aria-labelledby="s-privacy">
          <div className="card-head">
            <h2 id="s-privacy">Datenschutz</h2>
          </div>
          <div className="card-body">
            <div className="callout info">
              <ShieldCheck size={16} />
              <div className="small">
                <strong>Lokal und offline.</strong> Die App ist eine statische Webanwendung ohne Server-Komponente. Messwerte werden
                ausschließlich in der IndexedDB dieses Browsers gespeichert. Es gibt kein Tracking, keine Analysedienste, keine externen
                Schriftarten und keine automatischen Uploads. Messwerte erscheinen nie in URLs oder Protokollen.
              </div>
            </div>
            <div className="callout warning">
              <Lock size={16} />
              <div className="small">
                <strong>Grenze:</strong> Die lokale Datenbank ist <strong>nicht verschlüsselt</strong>. Wer Zugriff auf dieses Gerät und
                Browserprofil hat, kann die Daten lesen. Nutze ein geschütztes Benutzerkonto, ggf. ein privates Browserprofil, und
                verschlüsselte Exporte für Sicherungen.
              </div>
            </div>
            <dl className="kv" data-testid="storage-counts">
              <dt>
                <Database size={14} /> Profile
              </dt>
              <dd>{counts?.profiles ?? '–'}</dd>
              <dt>Vergleiche</dt>
              <dd>{counts?.comparisons ?? '–'}</dd>
              <dt>Wettbewerbe / Einträge</dt>
              <dd>
                {counts?.competitions ?? '–'} / {counts?.entries ?? '–'}
              </dd>
              <dt>Kalibrierungen</dt>
              <dd>{counts?.calibrations ?? '–'}</dd>
              <dt>Verlaufseinträge</dt>
              <dd>{counts?.history ?? '–'}</dd>
            </dl>
            <p className="small faint">
              Altersbestätigung: {s.ageConfirmedAt ? new Date(s.ageConfirmedAt).toLocaleString('de-DE') : '–'} (nur lokal gespeichert)
            </p>
          </div>
        </section>

        <section className="card" aria-labelledby="s-data">
          <div className="card-head">
            <h2 id="s-data">Daten sichern & löschen</h2>
          </div>
          <div className="card-body">
            <p className="small muted">Vollständige Sicherung aller Profile, Vergleiche und Wettbewerbe als JSON-Datei – optional mit Passwort verschlüsselt.</p>
            <DataTransfer kind="full" />
            <hr className="divider" />
            <p className="small muted">
              Entfernt <strong>alle</strong> lokalen Daten dieser App unwiderruflich: Datenbank, Entwürfe, Einstellungen, Kalibrierung und
              Altersbestätigung.
            </p>
            <div>
              <button type="button" className="btn btn-danger" onClick={() => setConfirmOpen(true)} data-testid="btn-delete-all">
                <Trash2 size={15} /> Alle lokalen Daten löschen
              </button>
            </div>
          </div>
        </section>
      </div>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Alle lokalen Daten löschen?"
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmOpen(false)}>
              Abbrechen
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={confirmText.trim().toUpperCase() !== 'LÖSCHEN'}
              data-testid="btn-delete-confirm"
              onClick={async () => {
                await deleteAllLocalData();
                useEditor.getState().newDraft();
                useSettings.getState().resetAll();
                setConfirmOpen(false);
                setConfirmText('');
                toast.success('Alle lokalen Daten wurden gelöscht.');
              }}
            >
              Endgültig löschen
            </button>
          </>
        }
      >
        <p>Dieser Schritt kann nicht rückgängig gemacht werden. Erstelle vorher ggf. einen (verschlüsselten) Export.</p>
        <div className="field">
          <label className="field-label" htmlFor="confirm-del">
            Zur Bestätigung „LÖSCHEN“ eingeben
          </label>
          <input id="confirm-del" className="input" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} data-testid="delete-confirm-input" autoComplete="off" />
        </div>
      </Dialog>
    </>
  );
}
