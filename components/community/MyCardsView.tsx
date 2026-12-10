'use client';
/**
 * Meine Modellkarten: veröffentlichen, Sichtbarkeit/Ranglisten ändern, löschen; Grenzen (Basis/Premium).
 * Darunter: Stand der eigenen Verifizierung (Banner) und Verifizierung von Messwerten (ADR-0019).
 */
import { CloudUpload, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Card, Visibility } from '@/domain/online/contract';
import { Switch } from '@/components/ui/Switch';
import { useT } from '@/i18n';
import { getApi, useOnline } from '@/online/session';
import { CardTile, ConfirmDialog, LoadState, useAction, useTC } from './common';
import { PublishCardDialog } from './PublishCardDialog';
import { useMyCards } from './useCommunityData';
import { VerificationSection } from './VerificationSection';
import { VerificationPromo } from '@/components/verification/VerificationPromo';

export function MyCardsView() {
  const t = useT();
  const tc = useTC();
  const tm = tc.myCards;
  const ent = useOnline((s) => s.me?.entitlements);
  const cards = useMyCards();
  const [publishOpen, setPublishOpen] = useState(false);
  const [toDelete, setToDelete] = useState<Card | null>(null);
  const [busy, run] = useAction();
  const used = cards.data?.items.length ?? 0;
  const max = ent?.limits.cards ?? 0;
  const plan = ent?.premium ? tc.account.planPremium : tc.account.planFree;

  // Jede Änderung der Veröffentlichung wird ausdrücklich bestätigt (publishConsent)
  const [pending, setPending] = useState<{ card: Card; patch: { visibility?: Visibility; ranked?: boolean } } | null>(null);
  const update = (card: Card, patch: { visibility?: Visibility; ranked?: boolean }) =>
    setPending({ card, patch: { ...patch, ...(patch.visibility === 'private' ? { ranked: false } : {}) } });
  const confirmUpdate = async () => {
    const api = getApi();
    if (!api || !pending) return;
    const { card, patch } = pending;
    const r = await run(() => api.updateCard(card.id, { ...patch, publishConsent: true }), tm.updated);
    setPending(null);
    if (r.ok) cards.setData((d) => (d ? { ...d, items: d.items.map((c) => (c.id === card.id ? r.value : c)) } : d));
  };

  return (
    <div className="stack">
      <section className="card" aria-labelledby="mycards-h" data-testid="mycards">
        <div className="card-head">
          <h2 id="mycards-h">{tm.heading}</h2>
          <span className="spacer" />
          <span className="small muted" data-testid="mycards-limits">
            {tm.limit(used, max, plan)}
          </span>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setPublishOpen(true)} data-testid="mycards-publish">
            <CloudUpload size={14} /> {tm.publish}
          </button>
        </div>
        <div className="card-body stack">
          <p className="small muted">{tm.intro}</p>
          {used >= max && max > 0 && <div className="callout warning small">{tm.limitReached}</div>}
          <LoadState loading={cards.loading && !cards.data} error={cards.error} onRetry={cards.reload} />
          {cards.data && cards.data.items.length === 0 && <p className="small muted">{tm.empty}</p>}
          <div className="card-grid" data-testid="mycards-list">
            {cards.data?.items.map((c) => (
              <CardTile
                key={c.id}
                card={c}
                extra={
                  <div className="stack" style={{ gap: 6 }}>
                    <label className="row small" style={{ gap: 6 }}>
                      <span>{tc.publish.visibility}</span>
                      <select className="select input" style={{ width: 'auto' }} value={c.visibility} disabled={busy} onChange={(e) => update(c, { visibility: e.target.value as Visibility })} data-testid={`mycard-visibility-${c.id}`}>
                        {(['public', 'members', 'private'] as const).map((v) => (
                          <option key={v} value={v}>
                            {tc.common.visibility[v]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div data-testid={`mycard-ranked-${c.id}`}>
                      <Switch label={tm.ranked} checked={c.ranked} onChange={(v) => (c.visibility !== 'private' || !v) && update(c, { ranked: v })} />
                    </div>
                    {c.visibility === 'private' && <span className="small faint">{tm.rankedNeedsVisible}</span>}
                    <div>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setToDelete(c)} data-testid={`mycard-delete-${c.id}`}>
                        <Trash2 size={13} /> {t.common.delete}
                      </button>
                    </div>
                  </div>
                }
              />
            ))}
          </div>
        </div>
        <PublishCardDialog
          open={publishOpen}
          onClose={() => setPublishOpen(false)}
          usedCards={used}
          onPublished={(card) => cards.setData((d) => (d ? { ...d, items: [card, ...d.items] } : { items: [card], page: 1, hasMore: false, total: null }))}
        />
        <ConfirmDialog
          open={pending !== null}
          title={tm.confirmTitle}
          confirmLabel={tc.common.confirm}
          busy={busy}
          testId="mycard-update-confirm"
          onClose={() => setPending(null)}
          onConfirm={confirmUpdate}
        >
          <p>{tm.confirmText}</p>
          {pending?.patch.visibility && (
            <p className="small muted">
              {tc.publish.visibility}: {tc.common.visibility[pending.patch.visibility]}
            </p>
          )}
          {pending?.patch.ranked !== undefined && (
            <p className="small muted">
              {tm.ranked}: {pending.patch.ranked ? t.common.yes : t.common.no}
            </p>
          )}
        </ConfirmDialog>
        <ConfirmDialog
          open={toDelete !== null}
          title={tm.heading}
          confirmLabel={tc.common.confirm}
          danger
          busy={busy}
          testId="mycard-delete-confirm"
          onClose={() => setToDelete(null)}
          onConfirm={async () => {
            const api = getApi();
            if (!api || !toDelete) return;
            const target = toDelete;
            const r = await run(() => api.deleteCard(target.id), tm.deleted);
            setToDelete(null);
            if (r.ok) cards.setData((d) => (d ? { ...d, items: d.items.filter((x) => x.id !== target.id) } : d));
          }}
        >
          <p>{toDelete ? tm.deleteConfirm(toDelete.title) : ''}</p>
        </ConfirmDialog>
      </section>
      {/* Stand der eigenen Verifizierung (immer sichtbar) und nächster Schritt – darunter der Bereich selbst */}
      <VerificationPromo variant="banner" place="mycards" level={2} />
      {/* Verifizierung von Messwerten durch die Moderation (ADR-0019) */}
      <VerificationSection />
    </div>
  );
}
