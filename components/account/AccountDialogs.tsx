'use client';
/**
 * Globale Konto-Dialoge (in der AppShell): Anmelden/Registrieren aus der Kopfzeile, einmalige Anzeige eines neuen
 * Wiederherstellungsschlüssels (erst nach Bestätigung „gespeichert“ schließbar) und „Mein Modell übernehmen“.
 */
import { Check, Copy, Download, ShieldAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { downloadText } from '@/components/studio/PrintDialog';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/toast';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import { useLocale, useT } from '@/i18n';
import { formatDate } from '@/i18n/format';
import { AuthPanel } from './AuthPanel';
import { takeOverBuilderModel, useAuthUi } from './authUi';

export function AccountDialogs() {
  return (
    <>
      <AuthDialog />
      <RecoveryKeyDialog />
      <TakeoverDialog />
    </>
  );
}

function AuthDialog() {
  const t = useT();
  const dialog = useAuthUi((s) => s.dialog);
  const close = useAuthUi((s) => s.closeAuth);
  const open = useAuthUi((s) => s.openAuth);
  return (
    <Dialog open={dialog !== null} onClose={close} title={dialog ? t.account.panel.dialogTitle[dialog.mode] : ''} testId="auth-dialog" className="auth-dialog">
      {dialog && <AuthPanel mode={dialog.mode} onModeChange={(m) => open(m, dialog.reason)} reason={dialog.reason} />}
    </Dialog>
  );
}

function RecoveryKeyDialog() {
  const t = useT();
  const tk = t.account.recoveryKey;
  const tag = LOCALE_TAG[useLocale()];
  const recovery = useAuthUi((s) => s.recovery);
  const confirmRecovery = useAuthUi((s) => s.confirmRecovery);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const fresh = recovery?.origin !== 'register';
  return (
    <Dialog open={recovery !== null} onClose={() => {}} dismissible={false} title={fresh ? tk.titleNew : tk.title} testId="recovery-key-dialog">
      {recovery && (
        <div className="stack recovery-key">
          <p>{tk.intro}</p>
          {fresh && <p className="small muted">{tk.replaced}</p>}
          <div className="recovery-key-box">
            <span className="field-label" id="recovery-key-label">
              {tk.keyLabel}
            </span>
            <code className="recovery-key-code" aria-labelledby="recovery-key-label" data-testid="recovery-key">
              {recovery.key}
            </code>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn"
              data-testid="recovery-key-copy"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(recovery.key);
                  setCopied(true);
                  toast.success(tk.copied);
                } catch {
                  toast.error(tk.copyFailed);
                }
              }}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />} {tk.copy}
            </button>
            <button
              type="button"
              className="btn"
              data-testid="recovery-key-download"
              onClick={() => downloadText(tk.fileName, tk.fileText(recovery.pseudonym, recovery.key, formatDate(new Date().toISOString(), tag, true)), 'text/plain;charset=utf-8')}
            >
              <Download size={15} /> {tk.download}
            </button>
          </div>
          <div className="callout warning small">
            <ShieldAlert size={16} aria-hidden />
            <span>{tk.warning}</span>
          </div>
          <label className="check-row wrap">
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} data-testid="recovery-key-saved" />
            <span>{tk.confirm}</span>
          </label>
          <div className="row">
            <span className="spacer" />
            <button
              type="button"
              className="btn btn-primary"
              disabled={!saved}
              data-testid="recovery-key-continue"
              onClick={() => {
                setSaved(false);
                setCopied(false);
                confirmRecovery();
              }}
            >
              {tk.continue}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

function TakeoverDialog() {
  const t = useT();
  const tt = t.account.takeover;
  const router = useRouter();
  const open = useAuthUi((s) => s.offerTakeover);
  const close = useAuthUi((s) => s.closeTakeover);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onClose={close}
      title={tt.title}
      testId="takeover-dialog"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={close} data-testid="takeover-later">
            {tt.later}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            data-testid="takeover-accept"
            onClick={async () => {
              setBusy(true);
              try {
                const alias = await takeOverBuilderModel(tt.alias);
                toast.success(tt.done(alias));
                close();
                router.push('/');
              } catch {
                toast.error(tt.failed);
              } finally {
                setBusy(false);
              }
            }}
          >
            {tt.accept}
          </button>
        </>
      }
    >
      <p>{tt.text}</p>
    </Dialog>
  );
}
