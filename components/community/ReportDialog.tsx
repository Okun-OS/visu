'use client';
/**
 * Melden (überall wiederverwendet). Bei Direktnachrichten kann der entschlüsselte Text nur mit ausdrücklicher
 * Zustimmung als `excerpt` an die Moderation gehen – der Server kann ihn sonst nicht lesen.
 */
import { useId, useState } from 'react';
import { create } from 'zustand';
import { ReportReasonSchema, type ReportTargetSchema } from '@/domain/online/contract';
import type { z } from 'zod';
import { Dialog } from '@/components/ui/Dialog';
import { useT } from '@/i18n';
import { getApi } from '@/online/session';
import { CharCount, useAction, useTC } from './common';

export type ReportTarget = z.infer<typeof ReportTargetSchema>;
type Reason = z.infer<typeof ReportReasonSchema>;

interface ReportRequest {
  target: ReportTarget;
  /** Nur bei Direktnachrichten: entschlüsselter Text, der auf Wunsch offengelegt wird. */
  excerpt?: string;
}

const useReportState = create<{ request: ReportRequest | null }>(() => ({ request: null }));

/** Öffnet den Meldedialog. */
export function openReport(target: ReportTarget, excerpt?: string): void {
  useReportState.setState({ request: { target, ...(excerpt !== undefined ? { excerpt } : {}) } });
}

/** Einmal je Seite einbinden. */
export function ReportDialogHost() {
  const request = useReportState((s) => s.request);
  const close = () => useReportState.setState({ request: null });
  // Neu aufbauen je Meldung (frischer Formularzustand)
  return request ? <ReportForm key={`${request.target.type}:${request.target.id}`} request={request} onClose={close} /> : null;
}

function ReportForm({ request, onClose }: { request: ReportRequest; onClose: () => void }) {
  const t = useT();
  const tc = useTC();
  const tr = tc.report;
  const [reason, setReason] = useState<Reason>('harassment');
  const [details, setDetails] = useState('');
  const [disclose, setDisclose] = useState(false);
  const [busy, run] = useAction();
  const id = useId();

  const submit = async () => {
    const api = getApi();
    if (!api) return;
    const r = await run(
      () =>
        api.report({
          target: request.target,
          reason,
          details: details.trim(),
          ...(request.excerpt !== undefined && disclose ? { excerpt: request.excerpt.slice(0, 4000) } : {}),
        }),
      tr.sent,
    );
    if (r.ok) onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={tr.title}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t.common.cancel}
          </button>
          <button type="button" className="btn btn-danger" disabled={busy || details.length > 1000} onClick={submit} data-testid="report-submit">
            {tr.submit}
          </button>
        </>
      }
    >
      <div className="stack" data-testid="report-dialog">
        <p className="small muted">{tr.about(tr.targets[request.target.type])}</p>
        <div className="field">
          <label className="field-label" htmlFor={`${id}-reason`}>
            {tr.reason}
          </label>
          <select id={`${id}-reason`} className="select input" value={reason} onChange={(e) => setReason(e.target.value as Reason)} data-testid="report-reason">
            {ReportReasonSchema.options.map((r) => (
              <option key={r} value={r}>
                {tr.reasons[r]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${id}-details`}>
            {tr.details}
          </label>
          <textarea id={`${id}-details`} className="input" rows={4} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} data-testid="report-details" />
          <CharCount value={details} max={1000} />
        </div>
        {request.excerpt !== undefined && (
          <label className="check-row wrap">
            <input type="checkbox" checked={disclose} onChange={(e) => setDisclose(e.target.checked)} data-testid="report-excerpt-consent" />
            <span>{tc.messages.excerptConsent}</span>
          </label>
        )}
      </div>
    </Dialog>
  );
}
