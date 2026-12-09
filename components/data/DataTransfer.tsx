'use client';
import { Download, KeyRound, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/toast';
import { downloadText } from '@/components/studio/PrintDialog';
import { useLocale, useT } from '@/i18n';
import { passwordProblems } from '@/storage/crypto';
import { buildExport, importBundle, ImportError, parseExportFile, serializeExport, type ImportReport } from '@/storage/backup';

const stamp = () => new Date().toISOString().slice(0, 10);

/** Export (optional verschlüsselt) und Import mit Prüfbericht. Nur durch Nutzeraktion ausgelöst. */
export function DataTransfer({ kind = 'full', profileIds }: { kind?: 'full' | 'profiles'; profileIds?: string[] }) {
  const t = useT();
  const m = t.library.transfer;
  const locale = useLocale();
  const [exportOpen, setExportOpen] = useState(false);
  const [encrypt, setEncrypt] = useState(true);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [importText, setImportText] = useState<string | null>(null);
  const [importPw, setImportPw] = useState('');
  const [needsPw, setNeedsPw] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const problems = encrypt ? [...passwordProblems(pw, locale), ...(pw !== pw2 ? [m.passwordMismatch] : [])] : [];

  const doExport = async () => {
    setBusy(true);
    try {
      const bundle = await buildExport(kind, profileIds);
      const text = await serializeExport(bundle, encrypt ? pw : undefined);
      downloadText(`visu-${kind === 'full' ? 'backup' : 'profile'}-${stamp()}${encrypt ? '.enc' : ''}.json`, text);
      toast.success(m.exported(bundle.profiles.length, encrypt));
      setExportOpen(false);
      setPw('');
      setPw2('');
    } finally {
      setBusy(false);
    }
  };

  const runImport = async (text: string, password?: string) => {
    setBusy(true);
    try {
      const { bundle } = await parseExportFile(text, password, locale);
      const r = await importBundle(bundle, locale);
      setReport(r);
      setImportText(null);
      setNeedsPw(false);
      setImportPw('');
    } catch (e) {
      if (e instanceof ImportError && e.code === 'encrypted' && !password) {
        setNeedsPw(true);
      } else {
        toast.error(e instanceof Error ? e.message : m.importFailed);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="row">
      <button type="button" className="btn" onClick={() => setExportOpen(true)} data-testid="btn-export">
        <Download size={15} /> {t.common.export}
      </button>
      <button type="button" className="btn" onClick={() => fileRef.current?.click()} data-testid="btn-import">
        <Upload size={15} /> {t.common.import}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        data-testid="import-file"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const text = await f.text();
          setImportText(text);
          await runImport(text);
        }}
      />

      <Dialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title={kind === 'full' ? m.exportTitleFull : m.exportTitleProfiles}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setExportOpen(false)}>
              {t.common.cancel}
            </button>
            <button type="button" className="btn btn-primary" disabled={busy || problems.length > 0} onClick={doExport} data-testid="btn-export-confirm">
              <Download size={15} /> {busy ? m.creating : m.saveFile}
            </button>
          </>
        }
      >
        <p className="small muted">{m.localNotice}</p>
        <label className="switch">
          <input type="checkbox" checked={encrypt} onChange={(e) => setEncrypt(e.target.checked)} data-testid="export-encrypt" />
          <span>
            <KeyRound size={14} style={{ verticalAlign: '-2px' }} /> {m.encryptLabel}
          </span>
        </label>
        {encrypt && (
          <div className="grid-2">
            <div className="field">
              <label className="field-label" htmlFor="pw1">
                {m.password}
              </label>
              <input id="pw1" className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="pw2">
                {m.repeatPassword}
              </label>
              <input id="pw2" className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
            </div>
          </div>
        )}
        {encrypt && problems.length > 0 && pw.length > 0 && <p className="field-msg warning">{problems.join(' ')}</p>}
        {encrypt && <p className="small faint">{m.noRecovery}</p>}
      </Dialog>

      <Dialog
        open={needsPw}
        onClose={() => {
          setNeedsPw(false);
          setImportText(null);
        }}
        title={m.encryptedTitle}
        footer={
          <button type="button" className="btn btn-primary" disabled={busy || !importPw || !importText} onClick={() => importText && runImport(importText, importPw)}>
            {m.decryptAndImport}
          </button>
        }
      >
        <div className="field">
          <label className="field-label" htmlFor="ipw">
            {m.password}
          </label>
          <input id="ipw" className="input" type="password" autoComplete="current-password" value={importPw} onChange={(e) => setImportPw(e.target.value)} />
        </div>
      </Dialog>

      <Dialog
        open={!!report}
        onClose={() => setReport(null)}
        title={m.reportTitle}
        footer={
          <button type="button" className="btn btn-primary" onClick={() => setReport(null)}>
            {t.common.ok}
          </button>
        }
      >
        {report && (
          <dl className="kv" data-testid="import-report">
            <dt>{m.reportImported}</dt>
            <dd>{report.imported}</dd>
            <dt>{m.reportRenamed}</dt>
            <dd>{report.renamedDueToConflict}</dd>
            <dt>{m.reportUnchanged}</dt>
            <dd>{report.unchanged}</dd>
            <dt>{m.reportRelated}</dt>
            <dd>
              {report.comparisons} / {report.competitions} / {report.entries}
            </dd>
            <dt>{m.reportRejected}</dt>
            <dd>{report.rejected.length}</dd>
          </dl>
        )}
        {report && report.rejected.length > 0 && (
          <ul className="small" style={{ margin: 0, paddingLeft: 16 }}>
            {report.rejected.map((r) => (
              <li key={r.index}>{m.rejectedEntry(r.index + 1, r.reason)}</li>
            ))}
          </ul>
        )}
      </Dialog>
    </div>
  );
}
