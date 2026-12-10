'use client';
/**
 * Galerie der Modellkarten (synthetische Darstellung, keine Fotos) und Kartendetail mit 3D-Ansicht,
 * Übernahme in die lokale Bibliothek („<Titel> (Community)“, Tag „community“, Herkunft bleibt).
 */
import { EyeOff, Flag, LibraryBig, UserRound } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { CameraMode } from '@/domain/comparison/comparison';
import type { Card } from '@/domain/online/contract';
import { formatLength, formatPercent, formatVolume, lengthUnitFor } from '@/domain/units';
import { heightRatio } from '@/domain/model/metrics';
import { ViewerPanel } from '@/components/model/ViewerPanel';
import { computeModelData } from '@/components/model/useModelData';
import { ProvenanceBadge } from '@/components/ui/ProvenanceBadge';
import { useLocale, useT } from '@/i18n';
import { useApi, useAsync } from '@/online/hooks';
import { cardToProfileContent, COMMUNITY_TAG, hasBodyData, importedAlias } from '@/online/publish';
import { getApi, isModerator, useOnline } from '@/online/session';
import { useSettings } from '@/state/settings';
import { saveProfile } from '@/storage/profiles';
import type { ViewerModel } from '@/rendering/ModelViewer';
import { CardTile, LoadState, Pager, ProtocolChip, UserName, VerificationBadge, VisibilityBadge, useAction, useDateFormat, useTC } from './common';
import { openReport } from './ReportDialog';
import { go } from './route';

type Sort = 'new' | 'length' | 'circumference';

export function GalleryView() {
  const tc = useTC();
  const tg = tc.gallery;
  const api = useApi();
  const [sort, setSort] = useState<Sort>('new');
  const [page, setPage] = useState(1);
  const list = useAsync(api ? () => api.cards({ sort, page }) : null, [api, sort, page]);
  return (
    <section className="card" aria-labelledby="gallery-h">
      <div className="card-head">
        <h2 id="gallery-h">{tg.heading}</h2>
        <span className="spacer" />
        <label className="row small" style={{ gap: 6 }}>
          <span>{tg.sort}</span>
          <select
            className="select input"
            style={{ width: 'auto' }}
            value={sort}
            onChange={(e) => {
              setPage(1);
              setSort(e.target.value as Sort);
            }}
            data-testid="gallery-sort"
          >
            {(['new', 'length', 'circumference'] as const).map((s) => (
              <option key={s} value={s}>
                {tg.sortOptions[s]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="card-body stack">
        <p className="small muted">{tg.intro}</p>
        <LoadState loading={list.loading && !list.data} error={list.error} onRetry={list.reload} />
        {list.data && list.data.items.length === 0 && <p className="small muted">{tg.empty}</p>}
        <div className="card-grid" data-testid="gallery-grid">
          {list.data?.items.map((c) => <CardTile key={c.id} card={c} />)}
        </div>
        {list.data && <Pager page={page} hasMore={list.data.hasMore} onChange={setPage} testId="gallery-pager" />}
      </div>
    </section>
  );
}

/** Wertetabelle einer Karte (Einheiten der Einstellungen). */
function CardValueTable({ card, volumeMm3 }: { card: Card; volumeMm3: number | null }) {
  const t = useT();
  const unitSystem = useSettings((s) => s.unitSystem);
  const unit = lengthUnitFor(unitSystem);
  const m = card.content.measurements;
  const rows: [string, string][] = [
    [t.fields.length, formatLength(m.lengthMm, unit)],
    ...(m.circumferenceBaseMm !== undefined ? [[t.fields.circBase, formatLength(m.circumferenceBaseMm, unit)] as [string, string]] : []),
    ...(m.circumferenceMidMm !== undefined ? [[t.fields.circMid, formatLength(m.circumferenceMidMm, unit)] as [string, string]] : []),
    ...(m.circumferenceDistalMm !== undefined ? [[t.fields.circDistal, formatLength(m.circumferenceDistalMm, unit)] as [string, string]] : []),
    ...(m.glansLengthMm !== undefined ? [[t.fields.glansLength, formatLength(m.glansLengthMm, unit)] as [string, string]] : []),
    ...(m.glansCircumferenceMm !== undefined ? [[t.fields.glansCirc, formatLength(m.glansCircumferenceMm, unit)] as [string, string]] : []),
    ...(volumeMm3 !== null ? [[t.fields.volume, formatVolume(volumeMm3, unitSystem)] as [string, string]] : []),
    ...(card.content.bodyParameters.heightMm !== undefined ? [[t.fields.height, formatLength(card.content.bodyParameters.heightMm, unit)] as [string, string]] : []),
  ];
  const ratio = heightRatio(card.content);
  if (ratio !== null) rows.push([t.fields.heightRatio, formatPercent(ratio, 2)]);
  return (
    <dl className="kv" data-testid="card-values">
      {rows.map(([k, v]) => (
        <div key={k} style={{ display: 'contents' }}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function CardView({ id }: { id: string }) {
  const tc = useTC();
  const tg = tc.gallery;
  const t = useT();
  const api = useApi();
  const me = useOnline((s) => s.me);
  const mod = isModerator(me);
  const locale = useLocale();
  const unit = lengthUnitFor(useSettings((s) => s.unitSystem));
  const fmt = useDateFormat();
  const detail = useAsync(api ? () => api.card(id) : null, [api, id]);
  const card = detail.data;
  const [view, setView] = useState<CameraMode>('side');
  const [busy, run] = useAction();
  // Moderation: Zustand „ausgeblendet“ (vom Server, falls geliefert; danach lokal nachgeführt)
  const [hiddenOverride, setHidden] = useState<boolean | null>(null);

  const data = useMemo(() => {
    if (!card) return null;
    try {
      return computeModelData(cardToProfileContent(card), 'low', { locale, lengthUnit: unit });
    } catch {
      return null;
    }
  }, [card, locale, unit]);

  const models: ViewerModel[] = useMemo(
    () =>
      card && data?.meshes && data.metrics && data.model
        ? [{ key: card.id, meshes: data.meshes, metrics: data.metrics, skin: card.content.appearance.skinTone, elevationRad: data.model.elevationRad, appearance: card.content.appearance }]
        : [],
    [card, data],
  );

  const own = card && me?.user.id === card.owner.id;
  const serverHidden = !!card && 'hidden' in card && (card as { hidden?: unknown }).hidden === true;
  const hidden = hiddenOverride ?? serverHidden;

  return (
    <div className="stack" data-testid="card-detail">
      <div className="row">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => go('gallery')}>
          {tc.common.back}
        </button>
      </div>
      <LoadState loading={detail.loading && !card} error={detail.error} onRetry={detail.reload} notFound={tg.notFound} />
      {card && (
        <div className="card-detail-layout">
          <div className="stack">
            {models.length > 0 ? (
              <ViewerPanel
                models={models}
                view={view}
                onViewChange={setView}
                ariaLabel={tg.viewerAria(card.title)}
                height="min(56dvh, 520px)"
                fallback={<CardValueTable card={card} volumeMm3={data?.metrics?.volumeModelMm3 ?? null} />}
              />
            ) : (
              <div className="callout warning" data-testid="card-not-renderable">
                {tg.notRenderable}
              </div>
            )}
          </div>
          <section className="card" aria-labelledby="card-h">
            <div className="card-head">
              <h2 id="card-h" data-testid="card-title">
                {card.title}
              </h2>
            </div>
            <div className="card-body stack">
              {hidden && (
                <div className="callout warning small" data-testid="card-hidden">
                  {tg.hiddenCard}
                </div>
              )}
              <div className="row" style={{ gap: 6 }}>
                <VerificationBadge verification={card.verification} verifiedValues={card.verifiedValues} />
                <ProvenanceBadge provenance={card.content.provenance} />
                <VisibilityBadge visibility={card.visibility} />
                {hasBodyData(card.content) && <span className="badge">{tg.bodyIncluded}</span>}
                {own && <span className="badge accent">{tg.own}</span>}
              </div>
              {card.verifiedValues && card.verifiedValues.length > 0 && (
                <ul className="plain-list small verified-values" data-testid="card-verified-values">
                  {card.verifiedValues.map((v) => (
                    <li key={v.kind}>
                      <strong>{tc.verification.kinds[v.kind]}</strong>: {tc.verification.verify.verifiedBy(fmt(v.at, false), v.by ?? '')}
                      {v.basis === 'silhouette' && (
                        <>
                          {' · '}
                          <span data-testid={`card-verified-basis-${v.kind}`}>{tc.verification.basisSilhouette}</span>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <div className="small muted">
                {tg.owner} <UserName user={card.owner} /> · {tg.updatedAt(fmt(card.updatedAt))}
              </div>
              <div>
                <span className="small muted">{tg.protocol}: </span>
                <ProtocolChip card={card} />
                <span className="small muted">
                  {' '}
                  · {t.enums.lengthPath[card.content.measurementProtocol.lengthPath]} · {t.enums.measuredBy[card.content.measurementProtocol.measuredBy]}
                </span>
              </div>
              <h3 className="small">{tg.values}</h3>
              <CardValueTable card={card} volumeMm3={data?.metrics?.volumeModelMm3 ?? null} />
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  data-testid="card-import"
                  onClick={async () => {
                    const alias = importedAlias(card.title);
                    await run(() => saveProfile({ alias, content: cardToProfileContent(card), tags: [COMMUNITY_TAG] }), tg.imported(alias));
                  }}
                >
                  <LibraryBig size={15} /> {tg.import}
                </button>
                {!card.owner.deleted && (
                  <button type="button" className="btn" onClick={() => go('user', card.owner.pseudonym)} data-testid="card-owner">
                    <UserRound size={15} /> {tg.openOwner}
                  </button>
                )}
                {me && !own && (
                  <button type="button" className="btn btn-ghost" onClick={() => openReport({ type: 'card', id: card.id })} data-testid="card-report">
                    <Flag size={14} /> {tc.common.report}
                  </button>
                )}
                {own && (
                  <button type="button" className="btn btn-ghost" onClick={() => go('mycards')}>
                    {tc.publish.toMyCards}
                  </button>
                )}
                {mod && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy}
                    data-testid="mod-card-hide"
                    onClick={async () => {
                      const a = getApi();
                      if (!a) return;
                      const r = await run(() => a.modCard(card.id, { hidden: !hidden }), tc.mod.applied);
                      if (r.ok) setHidden(!hidden);
                    }}
                  >
                    <EyeOff size={14} /> {hidden ? tc.mod.show : tc.mod.hide}
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
