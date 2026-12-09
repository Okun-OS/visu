'use client';
/**
 * „Als Modellkarte veröffentlichen“: Quelle (Bibliotheksprofil oder Studio-Entwurf), Titel, Sichtbarkeit,
 * Ranglisten-Teilnahme und eine ausdrückliche Einwilligung, die genau benennt, was gesendet wird.
 * Körperdaten werden nur auf ausdrücklichen Wunsch mitgesendet (Standard: aus).
 */
import { CloudUpload } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useMemo, useState } from 'react';
import type { Card, Visibility } from '@/domain/online/contract';
import type { ProfileContent } from '@/domain/measurement/schema';
import { validateProfile } from '@/domain/measurement/validation';
import { Dialog } from '@/components/ui/Dialog';
import { Switch } from '@/components/ui/Switch';
import { useT } from '@/i18n';
import { refreshSession } from '@/online/actions';
import { hasBodyData, toCardContent } from '@/online/publish';
import { getApi, useOnline } from '@/online/session';
import { useEditor } from '@/state/editor';
import { listProfiles } from '@/storage/profiles';
import { useAction, useTC } from './common';

export const DRAFT_SOURCE = 'draft';

/** Ob Veröffentlichen möglich ist (Online an und angemeldet). Prüft die Sitzung einmalig. */
export function useCanPublish(): boolean {
  const enabled = useOnline((s) => s.enabled);
  const status = useOnline((s) => s.status);
  useEffect(() => {
    if (enabled && status === 'idle') void refreshSession();
  }, [enabled, status]);
  return enabled && status === 'loggedIn';
}

export function PublishCardDialog({
  open,
  onClose,
  initialSource,
  onPublished,
  usedCards,
}: {
  open: boolean;
  onClose: () => void;
  /** `draft` oder eine Profil-ID. */
  initialSource?: string;
  onPublished?: (card: Card) => void;
  /** Anzahl bereits veröffentlichter Karten (für den Hinweis auf die Grenze). */
  usedCards?: number;
}) {
  if (!open) return null;
  return <PublishForm onClose={onClose} initialSource={initialSource ?? DRAFT_SOURCE} {...(onPublished ? { onPublished } : {})} {...(usedCards !== undefined ? { usedCards } : {})} />;
}

function PublishForm({ onClose, initialSource, onPublished, usedCards }: { onClose: () => void; initialSource: string; onPublished?: (card: Card) => void; usedCards?: number }) {
  const t = useT();
  const tc = useTC();
  const tp = tc.publish;
  const id = useId();
  const profiles = useLiveQuery(() => listProfiles(), []);
  const draftAlias = useEditor((s) => s.alias);
  const draftContent = useEditor((s) => s.content);
  const limits = useOnline((s) => s.me?.entitlements);
  const [source, setSource] = useState(initialSource);
  const [title, setTitle] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<Visibility>('members');
  const [ranked, setRanked] = useState(false);
  const [includeBody, setIncludeBody] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, run] = useAction();

  const selected: { alias: string; content: ProfileContent } | null = useMemo(() => {
    if (source === DRAFT_SOURCE) return { alias: draftAlias.trim() || t.common.newModel, content: draftContent };
    const p = profiles?.find((x) => x.id === source);
    return p ? { alias: p.alias, content: p } : null;
  }, [source, draftAlias, draftContent, profiles, t.common.newModel]);

  const effectiveTitle = (title ?? selected?.alias ?? '').slice(0, 60);
  const invalid = selected ? validateProfile(selected.content).hasErrors : true;
  const bodyAvailable = selected ? hasBodyData(selected.content) : false;
  const rankedAllowed = visibility !== 'private';
  const atLimit = limits !== undefined && usedCards !== undefined && usedCards >= limits.limits.cards;
  const valid = !!selected && !invalid && effectiveTitle.trim().length > 0 && consent;

  const submit = async () => {
    const api = getApi();
    if (!api || !selected || !valid) return;
    const r = await run(
      () =>
        api.createCard({
          title: effectiveTitle.trim(),
          content: toCardContent(selected.content, { includeBody: includeBody && bodyAvailable }),
          visibility,
          ranked: ranked && rankedAllowed,
          publishConsent: true,
        }),
      tp.published(effectiveTitle.trim()),
    );
    if (r.ok) {
      onPublished?.(r.value);
      onClose();
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={tp.title}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t.common.cancel}
          </button>
          <button type="button" className="btn btn-primary" disabled={busy || !valid} onClick={submit} data-testid="publish-submit">
            <CloudUpload size={15} /> {tp.submit}
          </button>
        </>
      }
    >
      <div className="stack" data-testid="publish-dialog">
        <div className="field">
          <label className="field-label" htmlFor={`${id}-src`}>
            {tp.source}
          </label>
          <select
            id={`${id}-src`}
            className="select input"
            value={source}
            onChange={(e) => {
              setSource(e.target.value);
              setTitle(null);
              setConsent(false);
            }}
            data-testid="publish-source"
          >
            <option value={DRAFT_SOURCE}>{tp.draft(draftAlias.trim() || t.common.newModel)}</option>
            {(profiles ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.alias}
              </option>
            ))}
          </select>
          {profiles && profiles.length === 0 && <span className="field-hint small">{tp.noProfiles}</span>}
        </div>
        {invalid && selected && (
          <div className="callout danger small" role="alert" data-testid="publish-invalid">
            {tp.invalid}
          </div>
        )}
        <div className="field">
          <label className="field-label" htmlFor={`${id}-title`}>
            {tp.cardTitle}
          </label>
          <input id={`${id}-title`} className="input" maxLength={60} value={effectiveTitle} onChange={(e) => setTitle(e.target.value)} data-testid="publish-title" />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${id}-vis`}>
            {tp.visibility}
          </label>
          <select
            id={`${id}-vis`}
            className="select input"
            value={visibility}
            onChange={(e) => {
              const v = e.target.value as Visibility;
              setVisibility(v);
              if (v === 'private') setRanked(false);
            }}
            data-testid="publish-visibility"
          >
            {(['public', 'members', 'private'] as const).map((v) => (
              <option key={v} value={v}>
                {tc.common.visibility[v]}
              </option>
            ))}
          </select>
          <span className="field-hint small">{tc.common.visibilityHint}</span>
        </div>
        <div data-testid="publish-ranked">
          <Switch label={tp.ranked} checked={ranked && rankedAllowed} onChange={(v) => rankedAllowed && setRanked(v)} />
          <p className="small faint">{tp.rankedHint}</p>
        </div>
        <div data-testid="publish-body">
          {bodyAvailable ? (
            <>
              <Switch
                label={tp.includeBody}
                checked={includeBody}
                onChange={(v) => {
                  setIncludeBody(v);
                  setConsent(false);
                }}
              />
              <p className="small faint">{tp.includeBodyHint}</p>
            </>
          ) : (
            <p className="small faint">{tp.noBodyData}</p>
          )}
        </div>
        <div className="callout info small" data-testid="publish-what">
          <div className="stack" style={{ gap: 4 }}>
            <strong>{tp.whatHeading}</strong>
            <ul className="tight-list">
              <li>{tp.what.measurements}</li>
              <li>{tp.what.shape}</li>
              <li>{tp.what.protocol}</li>
              <li>{tp.what.appearance}</li>
              <li>{tp.what.provenance}</li>
              {includeBody && bodyAvailable && <li data-testid="publish-what-body">{tp.what.body}</li>}
            </ul>
            <span className="faint">{tp.notIncluded}</span>
            <span className="faint">
              {tc.common.unverified}: {tc.common.unverifiedTitle}
            </span>
          </div>
        </div>
        {atLimit && (
          <div className="callout warning small" data-testid="publish-limit">
            {tc.myCards.limitReached}
          </div>
        )}
        <label className="check-row wrap">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="publish-consent" />
          <span>{tp.consent}</span>
        </label>
      </div>
    </Dialog>
  );
}
