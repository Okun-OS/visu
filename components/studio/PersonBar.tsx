'use client';
/**
 * Personenleiste im Studio: alle gespeicherten Personen auf einen Blick, Wechsel per Klick, „Neue Person“.
 * Ungespeicherte Änderungen gehen nie still verloren – vor dem Wechsel wird nachgefragt.
 */
import { Plus, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { defaultContent } from '@/domain/measurement/defaults';
import type { Profile } from '@/domain/measurement/schema';
import { formatLength, lengthUnitFor } from '@/domain/units';
import { skinTone } from '@/rendering/skin';
import { Dialog } from '@/components/ui/Dialog';
import { useT } from '@/i18n';
import { isDirty, useEditor } from '@/state/editor';
import { useSettings } from '@/state/settings';
import { listProfiles } from '@/storage/profiles';

type Target = { kind: 'new' } | { kind: 'load'; profile: Profile };

function initials(alias: string): string {
  const parts = alias.trim().split(/\s+/).filter(Boolean);
  const s = parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : (parts[0] ?? '?').slice(0, 2);
  return s.toUpperCase();
}

/** Unveränderter neuer Entwurf – Wechsel ohne Nachfrage. */
function pristineDraft(s: ReturnType<typeof useEditor.getState>): boolean {
  return s.profileId === null && JSON.stringify(s.content) === JSON.stringify(defaultContent());
}

export function PersonBar({ onSave }: { onSave: () => Promise<boolean> }) {
  const t = useT();
  const tp = t.studio.page;
  const profiles = useLiveQuery(() => listProfiles(), []);
  const profileId = useEditor((s) => s.profileId);
  const alias = useEditor((s) => s.alias);
  const unit = lengthUnitFor(useSettings((s) => s.unitSystem));
  const [pending, setPending] = useState<Target | null>(null);

  const apply = (target: Target) => {
    const ed = useEditor.getState();
    if (target.kind === 'new') ed.newDraft();
    else ed.load(target.profile);
    setPending(null);
  };
  const request = (target: Target) => {
    const ed = useEditor.getState();
    if (target.kind === 'load' && target.profile.id === ed.profileId) return;
    if (isDirty(ed) && !pristineDraft(ed)) setPending(target);
    else apply(target);
  };

  const list = profiles ?? [];
  return (
    <nav className="person-bar" aria-label={tp.personsAria} data-testid="person-bar">
      <span className="person-bar-title">{tp.personsTitle}</span>
      <ul>
        {profileId === null && (
          <li>
            <span className="person-chip active draft" aria-current="true" data-testid="person-draft">
              <span className="person-avatar" aria-hidden>
                <UserRound size={15} />
              </span>
              <span className="person-text">
                <strong>{alias.trim() || tp.draftPerson}</strong>
                {alias.trim() && <small>{tp.draftPerson}</small>}
              </span>
            </span>
          </li>
        )}
        {list.map((p) => {
          const active = p.id === profileId;
          const h = p.bodyParameters.heightMm;
          return (
            <li key={p.id}>
              <button
                type="button"
                className={`person-chip${active ? ' active' : ''}`}
                aria-current={active ? 'true' : undefined}
                onClick={() => request({ kind: 'load', profile: p })}
                data-testid="person-chip"
              >
                <span className="person-avatar" aria-hidden style={{ background: skinTone(p.appearance.skinTone).body }}>
                  {initials(p.alias)}
                </span>
                <span className="person-text">
                  <strong>{p.alias}</strong>
                  <small>{tp.personMeta(h !== undefined ? formatLength(h, unit) : tp.noHeight, formatLength(p.measurements.lengthMm, unit))}</small>
                </span>
              </button>
            </li>
          );
        })}
        <li>
          <button type="button" className="person-chip add" onClick={() => request({ kind: 'new' })} data-testid="person-new">
            <span className="person-avatar" aria-hidden>
              <Plus size={16} />
            </span>
            <span className="person-text">
              <strong>{tp.newPerson}</strong>
            </span>
          </button>
        </li>
      </ul>
      {list.length > 0 && (
        <Link href="/library/" className="small person-bar-link">
          {tp.manageInLibrary}
        </Link>
      )}
      <Dialog
        open={pending !== null}
        onClose={() => setPending(null)}
        title={tp.switchTitle}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setPending(null)}>
              {t.common.cancel}
            </button>
            <button type="button" className="btn btn-danger" onClick={() => pending && apply(pending)} data-testid="switch-discard">
              {tp.switchDiscard}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              data-testid="switch-save"
              onClick={async () => {
                const target = pending;
                if (target && (await onSave())) apply(target);
              }}
            >
              {tp.switchSave}
            </button>
          </>
        }
      >
        <p>{tp.switchBody(alias.trim() || t.common.newModel)}</p>
      </Dialog>
    </nav>
  );
}
