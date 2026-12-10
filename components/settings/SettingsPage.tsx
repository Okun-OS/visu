'use client';
import { Database, Lock, LogIn, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useAuthUi } from '@/components/account/authUi';
import { useAccess } from '@/components/account/useAccess';
import { PageHeader } from '@/components/shell/PageHeader';
import { Dialog } from '@/components/ui/Dialog';
import { Segmented } from '@/components/ui/Segmented';
import { Switch } from '@/components/ui/Switch';
import { toast } from '@/components/ui/toast';
import { DataTransfer } from '@/components/data/DataTransfer';
import { LOCALES, LOCALE_TAG } from '@/domain/i18n/locale';
import { useLocale, useT } from '@/i18n';
import { formatDate } from '@/i18n/format';
import { useEditor } from '@/state/editor';
import { useSettings } from '@/state/settings';
import { deleteAllLocalData } from '@/storage/backup';
import { getDb } from '@/storage/db';
import { CalibrationTool } from './CalibrationTool';
import { OnlineSettings } from './OnlineSettings';
import { disableOnline } from '@/online/actions';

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
  const setLanguage = useSettings((st) => st.setLanguage);
  const t = useT();
  const locale = useLocale();
  const ts = t.settings;
  const counts = useCounts();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  // Kontomodus ohne Anmeldung: nur Sprache, Einheiten/Darstellung und Altersbestätigung (plus Verbindung/Lizenzen)
  const locked = useAccess().access === 'locked';
  const openAuth = useAuthUi((st) => st.openAuth);

  return (
    <>
      <PageHeader title={t.nav.settings.label} subtitle={ts.subtitle} />
      <div className="page settings">
        <section className="card" aria-labelledby="s-language">
          <div className="card-head">
            <h2 id="s-language">{ts.language.heading}</h2>
          </div>
          <div className="card-body">
            <div className="setting-row">
              <span>{ts.language.label}</span>
              <div data-testid="settings-language">
                <Segmented
                  label={ts.language.label}
                  value={locale}
                  onChange={setLanguage}
                  options={LOCALES.map((l) => ({ value: l.id, label: <span lang={l.id}>{l.label}</span> }))}
                />
              </div>
            </div>
            <p className="small faint">{ts.language.hint}</p>
          </div>
        </section>

        <section className="card" aria-labelledby="s-display">
          <div className="card-head">
            <h2 id="s-display">{ts.display.heading}</h2>
          </div>
          <div className="card-body">
            <div className="setting-row">
              <span>{t.shell.unitSystem}</span>
              <Segmented
                label={t.shell.unitSystem}
                value={s.unitSystem}
                onChange={s.setUnitSystem}
                options={[
                  { value: 'metric', label: ts.display.unitMetric },
                  { value: 'imperial', label: ts.display.unitImperial },
                ]}
              />
            </div>
            <p className="small faint">{ts.display.unitHint}</p>
            <div className="setting-row">
              <span>{ts.display.girthInput}</span>
              <div data-testid="settings-girth-input">
                <Segmented
                  label={ts.display.girthInput}
                  value={s.girthInput}
                  onChange={s.setGirthInput}
                  options={[
                    { value: 'circumference', label: ts.display.girthCircumference },
                    { value: 'diameter', label: ts.display.girthDiameter },
                  ]}
                />
              </div>
            </div>
            <p className="small faint">{ts.display.girthHint}</p>
            <div className="setting-row">
              <span>{ts.display.theme}</span>
              <Segmented
                label={ts.display.theme}
                value={s.theme}
                onChange={s.setTheme}
                options={[
                  { value: 'system', label: ts.display.themeSystem },
                  { value: 'dark', label: ts.display.themeDark },
                  { value: 'light', label: ts.display.themeLight },
                ]}
              />
            </div>
            <div className="setting-row">
              <span>{ts.display.displayMode}</span>
              <Segmented
                label={ts.display.displayModeLabel}
                value={s.displayMode}
                onChange={s.setDisplayMode}
                options={[
                  { value: 'realistic', label: ts.display.realistic },
                  { value: 'medical', label: ts.display.medical },
                ]}
              />
            </div>
            <div className="row" style={{ gap: 20 }}>
              <Switch label={ts.display.grid} checked={s.showGrid} onChange={() => s.toggle('showGrid')} />
              <Switch label={ts.display.dimensions} checked={s.showDimensions} onChange={() => s.toggle('showDimensions')} />
              <Switch label={ts.display.centerline} checked={s.showCenterline} onChange={() => s.toggle('showCenterline')} />
            </div>
            <div className="row" style={{ gap: 20 }}>
              <Switch label={ts.display.bodyContext} checked={s.showBodyContext} onChange={() => s.toggle('showBodyContext')} />
              <Switch label={ts.display.highQuality} checked={s.highQuality} onChange={() => s.toggle('highQuality')} />
            </div>
          </div>
        </section>

        {locked ? (
          <section className="card settings-locked" aria-labelledby="s-locked" data-testid="settings-locked">
            <div className="card-head">
              <h2 id="s-locked">
                <Lock size={15} aria-hidden /> {t.account.gate.pages.settings.title}
              </h2>
            </div>
            <div className="card-body stack">
              <p className="small">{t.account.gate.settingsLocked}</p>
              <p className="small faint">{ts.privacy.ageConfirmed(s.ageConfirmedAt ? formatDate(s.ageConfirmedAt, LOCALE_TAG[locale], true) : '–')}</p>
              <div className="row" style={{ gap: 8 }}>
                <button type="button" className="btn btn-primary" onClick={() => openAuth('register')}>
                  <UserPlus size={15} aria-hidden /> {t.account.gate.ctaRegister}
                </button>
                <button type="button" className="btn" onClick={() => openAuth('login')}>
                  <LogIn size={15} aria-hidden /> {t.account.gate.ctaLogin}
                </button>
              </div>
            </div>
          </section>
        ) : (
          <>
            <section className="card" aria-labelledby="s-calib">
              <div className="card-head">
                <h2 id="s-calib">{ts.calibrationHeading}</h2>
              </div>
              <div className="card-body">
                <CalibrationTool />
              </div>
            </section>

            <section className="card" aria-labelledby="s-privacy">
              <div className="card-head">
                <h2 id="s-privacy">{ts.privacy.heading}</h2>
              </div>
              <div className="card-body">
                <div className="callout info">
                  <ShieldCheck size={16} />
                  <div className="small">
                    <strong>{ts.privacy.localStrong}</strong>
                    {ts.privacy.local}
                  </div>
                </div>
                <div className="callout warning">
                  <Lock size={16} />
                  <div className="small">
                    <strong>{ts.privacy.limitStrong}</strong>
                    {ts.privacy.limit1}
                    <strong>{ts.privacy.limitEmphasis}</strong>
                    {ts.privacy.limit2}
                  </div>
                </div>
                <dl className="kv" data-testid="storage-counts">
                  <dt>
                    <Database size={14} /> {ts.privacy.profiles}
                  </dt>
                  <dd>{counts?.profiles ?? '–'}</dd>
                  <dt>{ts.privacy.comparisons}</dt>
                  <dd>{counts?.comparisons ?? '–'}</dd>
                  <dt>{ts.privacy.competitionsEntries}</dt>
                  <dd>
                    {counts?.competitions ?? '–'} / {counts?.entries ?? '–'}
                  </dd>
                  <dt>{ts.privacy.calibrations}</dt>
                  <dd>{counts?.calibrations ?? '–'}</dd>
                  <dt>{ts.privacy.history}</dt>
                  <dd>{counts?.history ?? '–'}</dd>
                </dl>
                <p className="small faint">{ts.privacy.ageConfirmed(s.ageConfirmedAt ? formatDate(s.ageConfirmedAt, LOCALE_TAG[locale], true) : '–')}</p>
              </div>
            </section>
          </>
        )}

        <OnlineSettings />

        <section className="card" aria-labelledby="s-credits" data-testid="credits">
          <div className="card-head">
            <h2 id="s-credits">{ts.credits.heading}</h2>
          </div>
          <div className="card-body stack" style={{ gap: 6 }}>
            <p className="small muted">{ts.credits.intro}</p>
            <p className="small">{ts.credits.body}</p>
            <p className="small">{ts.credits.skins}</p>
            <p className="small">
              {/* Vorlage liegt im Repository (public/assets/genital-template, siehe LICENSE.md dort) */}
              {ts.credits.template('Realistic Penis Rigged', 'ThineCrawler')}{' '}
              <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">
                {ts.credits.licenseLink}
              </a>
            </p>
            <p className="small">{ts.credits.hands}</p>
            <p className="small">{ts.credits.data}</p>
          </div>
        </section>

        {!locked && (
          <section className="card" aria-labelledby="s-data">
            <div className="card-head">
              <h2 id="s-data">{ts.data.heading}</h2>
            </div>
            <div className="card-body">
              <p className="small muted">{ts.data.backupHint}</p>
              <DataTransfer kind="full" />
              <hr className="divider" />
              <p className="small muted">
                {ts.data.delete1}
                <strong>{ts.data.deleteStrong}</strong>
                {ts.data.delete2}
              </p>
              <div>
                <button type="button" className="btn btn-danger" onClick={() => setConfirmOpen(true)} data-testid="btn-delete-all">
                  <Trash2 size={15} /> {ts.data.deleteAll}
                </button>
              </div>
            </div>
          </section>
        )}
      </div>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={ts.data.dialogTitle}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmOpen(false)}>
              {t.common.cancel}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={confirmText.trim().toLocaleUpperCase(LOCALE_TAG[locale]) !== ts.data.confirmWord}
              data-testid="btn-delete-confirm"
              onClick={async () => {
                // Online-Sitzung beenden (best effort) und lokalen Online-Zustand verwerfen – Serverdaten bleiben
                await disableOnline();
                await deleteAllLocalData();
                useEditor.getState().newDraft();
                useSettings.getState().resetAll();
                setConfirmOpen(false);
                setConfirmText('');
                toast.success(ts.data.deleted);
              }}
            >
              {ts.data.confirmDelete}
            </button>
          </>
        }
      >
        <p>{ts.data.dialogText}</p>
        <div className="field">
          <label className="field-label" htmlFor="confirm-del">
            {ts.data.confirmLabel(ts.data.confirmWord)}
          </label>
          <input id="confirm-del" className="input" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} data-testid="delete-confirm-input" autoComplete="off" />
        </div>
      </Dialog>
    </>
  );
}
