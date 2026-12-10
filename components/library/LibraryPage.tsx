'use client';
import { CloudUpload, Columns2, Copy, FolderOpen, History, Pencil, Search, Star, Trash2, Users } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import { PRESETS, defaultContent, presetText } from '@/domain/measurement/defaults';
import { EXAMPLE_PEOPLE, exampleAlias, exampleContent, type ExamplePerson } from '@/domain/measurement/examples';
import type { Profile, Provenance, PenileState } from '@/domain/measurement/schema';
import { formatLength, lengthUnitFor } from '@/domain/units';
import { PageHeader } from '@/components/shell/PageHeader';
import { Dialog } from '@/components/ui/Dialog';
import { ProvenanceBadge } from '@/components/ui/ProvenanceBadge';
import { toast } from '@/components/ui/toast';
import { DataTransfer } from '@/components/data/DataTransfer';
import { VerificationPromo } from '@/components/verification/VerificationPromo';
import { useLocale, useT } from '@/i18n';
import { formatDate } from '@/i18n/format';
import { useEditor } from '@/state/editor';
import { useSettings } from '@/state/settings';
import { recordHistory, listHistory } from '@/storage/history';
import { deleteProfile, duplicateProfile, listProfiles, renameProfile, toggleFavorite } from '@/storage/profiles';
import { MAX_COMPARE, useCompareSelection } from '@/state/compare';
import { PublishCardDialog, useCanPublish } from '@/components/community/PublishCardDialog';

type SortKey = 'updated' | 'alias' | 'length';

const PROVENANCES: readonly Provenance[] = ['selfReported', 'synthetic', 'reference'];
const STATES: readonly PenileState[] = ['erect', 'flaccid', 'stretched'];

export function LibraryPage() {
  const router = useRouter();
  const t = useT();
  const m = t.library;
  const locale = useLocale();
  const tag = LOCALE_TAG[locale];
  const profiles = useLiveQuery(() => listProfiles(), []);
  const history = useLiveQuery(() => listHistory(12), []);
  const unit = lengthUnitFor(useSettings((s) => s.unitSystem));
  const load = useEditor((s) => s.load);
  const compareSel = useCompareSelection();
  const [q, setQ] = useState('');
  const [prov, setProv] = useState<Provenance | 'all'>('all');
  const [state, setState] = useState<PenileState | 'all'>('all');
  const [favOnly, setFavOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>('updated');
  const [selected, setSelected] = useState<string[]>([]);
  const [toDelete, setToDelete] = useState<Profile | null>(null);
  const [toRename, setToRename] = useState<Profile | null>(null);
  const [newAlias, setNewAlias] = useState('');
  // Optional: Veröffentlichen als Modellkarte (nur mit eingeschalteten Online-Funktionen und Anmeldung)
  const canPublish = useCanPublish();
  const [publishId, setPublishId] = useState<string | null>(null);

  const list = useMemo(() => {
    const term = q.trim().toLocaleLowerCase(tag);
    const out = (profiles ?? []).filter(
      (p) =>
        (!term || p.alias.toLocaleLowerCase(tag).includes(term) || p.tags.some((x) => x.toLocaleLowerCase(tag).includes(term))) &&
        (prov === 'all' || p.provenance === prov) &&
        (state === 'all' || p.measurementProtocol.state === state) &&
        (!favOnly || p.favorite),
    );
    return out.sort((a, b) =>
      sort === 'alias' ? a.alias.localeCompare(b.alias, tag) : sort === 'length' ? b.measurements.lengthMm - a.measurements.lengthMm : b.updatedAt.localeCompare(a.updatedAt),
    );
  }, [profiles, q, prov, state, favOnly, sort, tag]);

  const open = async (p: Profile) => {
    load(p);
    await recordHistory({ kind: 'profile-opened', refId: p.id, label: p.alias });
    router.push('/');
  };

  const openPreset = (presetId: string) => {
    const preset = PRESETS.find((x) => x.id === presetId);
    if (!preset) return;
    useEditor.getState().startDraft(preset.apply(defaultContent()), presetText(preset, locale).label);
    router.push('/');
  };

  const toggleSel = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const openExample = (e: ExamplePerson) => {
    useEditor.getState().startDraft(exampleContent(e), exampleAlias(e, locale));
    router.push('/');
  };
  type QuickSet = { label: string; ids: string[]; scene: 'models' | 'people'; arrangement: 'sideBySide' | 'backToBack' | 'facing' };
  const quickSets: QuickSet[] = [
    { label: m.pairTallSmallVsShortLarge, ids: ['example:200-small', 'example:160-large'], scene: 'people', arrangement: 'backToBack' },
    { label: m.pairSameHeight, ids: ['example:180-small', 'example:180-large'], scene: 'people', arrangement: 'facing' },
    { label: m.pairExtremes, ids: ['example:160-small', 'example:160-large', 'example:200-small', 'example:200-large'], scene: 'people', arrangement: 'sideBySide' },
    { label: m.pairAllSmall, ids: EXAMPLE_PEOPLE.filter((e) => e.size === 'small').map((e) => e.id), scene: 'people', arrangement: 'sideBySide' },
  ];
  const runQuickSet = (q: QuickSet) => {
    compareSel.set(q.ids);
    compareSel.setIncludeDraft(false);
    compareSel.setView({ scene: q.scene, peopleArrangement: q.arrangement, partnerId: q.ids[1] ?? null });
    router.push('/compare/');
  };

  return (
    <>
      <PageHeader title={t.nav.library.label} subtitle={m.subtitle(profiles?.length ?? 0)} />
      <div className="page">
        <div className="library-layout">
          <section className="card" aria-labelledby="lib-title">
            <div className="card-head">
              <h2 id="lib-title">{m.profilesTitle}</h2>
              <span className="spacer" />
              <DataTransfer kind="profiles" {...(selected.length ? { profileIds: selected } : {})} />
            </div>
            <div className="card-body">
              <VerificationPromo variant="inline" place="library" />
              <div className="row filters">
                <div className="search">
                  <Search size={15} aria-hidden />
                  <input className="input" placeholder={m.searchPlaceholder} aria-label={m.searchLabel} value={q} onChange={(e) => setQ(e.target.value)} />
                </div>
                <select className="select input" style={{ width: 'auto' }} aria-label={m.filterProvenance} value={prov} onChange={(e) => setProv(e.target.value as Provenance | 'all')}>
                  <option value="all">{m.allProvenances}</option>
                  {PROVENANCES.map((k) => (
                    <option key={k} value={k}>
                      {t.provenance[k].option}
                    </option>
                  ))}
                </select>
                <select className="select input" style={{ width: 'auto' }} aria-label={m.filterState} value={state} onChange={(e) => setState(e.target.value as PenileState | 'all')}>
                  <option value="all">{m.allStates}</option>
                  {STATES.map((k) => (
                    <option key={k} value={k}>
                      {t.enums.state[k]}
                    </option>
                  ))}
                </select>
                <select className="select input" style={{ width: 'auto' }} aria-label={m.sortLabel} value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                  <option value="updated">{m.sortUpdated}</option>
                  <option value="alias">{t.common.name}</option>
                  <option value="length">{t.fields.length}</option>
                </select>
                <button type="button" className="btn btn-icon" aria-pressed={favOnly} aria-label={m.favoritesOnly} title={m.favoritesOnly} onClick={() => setFavOnly((v) => !v)}>
                  <Star size={15} fill={favOnly ? 'currentColor' : 'none'} />
                </button>
              </div>

              {selected.length > 0 && (
                <div className="callout info row">
                  <span>{m.selectedCount(selected.length)}</span>
                  <span className="spacer" />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      compareSel.set(selected.slice(0, MAX_COMPARE));
                      router.push('/compare/');
                    }}
                  >
                    <Columns2 size={14} /> {m.compare}
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSelected([])}>
                    {m.clearSelection}
                  </button>
                </div>
              )}

              {profiles && profiles.length === 0 ? (
                <div className="empty">
                  <FolderOpen size={28} />
                  <p>{m.emptyTitle}</p>
                  <p className="small">{m.emptyHint}</p>
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="table" data-testid="profile-table">
                    <thead>
                      <tr>
                        <th style={{ width: 32 }}>
                          <span className="sr-only">{m.col.select}</span>
                        </th>
                        <th>{t.common.name}</th>
                        <th>{m.col.provenance}</th>
                        <th>{t.fields.state}</th>
                        <th className="num">{t.fields.length}</th>
                        <th className="num">{m.col.circMid}</th>
                        <th>{m.col.updated}</th>
                        <th className="num">{m.col.actions}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <input type="checkbox" aria-label={m.selectProfile(p.alias)} checked={selected.includes(p.id)} onChange={() => toggleSel(p.id)} />
                          </td>
                          <td>
                            <button type="button" className="link-btn" onClick={() => open(p)} title={m.openInStudio}>
                              {p.favorite && <Star size={12} fill="currentColor" className="fav" />} {p.alias}
                            </button>
                          </td>
                          <td>
                            <ProvenanceBadge provenance={p.provenance} />
                          </td>
                          <td>{t.enums.state[p.measurementProtocol.state]}</td>
                          <td className="num">{formatLength(p.measurements.lengthMm, unit)}</td>
                          <td className="num">{p.measurements.circumferenceMidMm !== undefined ? formatLength(p.measurements.circumferenceMidMm, unit) : '–'}</td>
                          <td className="small muted">{formatDate(p.updatedAt, tag)}</td>
                          <td className="num">
                            <div className="row" style={{ justifyContent: 'flex-end', gap: 2, flexWrap: 'nowrap' }}>
                              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={m.openProfile(p.alias)} title={m.openInStudio} onClick={() => open(p)}>
                                <FolderOpen size={14} />
                              </button>
                              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={m.favoriteProfile(p.alias)} aria-pressed={p.favorite} title={t.common.favorite} onClick={() => toggleFavorite(p.id)}>
                                <Star size={14} fill={p.favorite ? 'currentColor' : 'none'} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon btn-sm"
                                aria-label={m.renameProfile(p.alias)}
                                title={t.common.rename}
                                onClick={() => {
                                  setToRename(p);
                                  setNewAlias(p.alias);
                                }}
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon btn-sm"
                                aria-label={m.duplicateProfile(p.alias)}
                                title={t.common.duplicate}
                                onClick={async () => {
                                  const c = await duplicateProfile(p.id, new Date(), t.common.copyWord);
                                  if (c) toast.success(m.copyCreated(c.alias));
                                }}
                              >
                                <Copy size={14} />
                              </button>
                              {canPublish && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-icon btn-sm"
                                  aria-label={t.community.publish.actionFor(p.alias)}
                                  title={t.community.publish.action}
                                  onClick={() => setPublishId(p.id)}
                                  data-testid={`library-publish-${p.id}`}
                                >
                                  <CloudUpload size={14} />
                                </button>
                              )}
                              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={m.deleteProfile(p.alias)} title={t.common.delete} onClick={() => setToDelete(p)}>
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {list.length === 0 && (profiles?.length ?? 0) > 0 && (
                        <tr>
                          <td colSpan={8} className="muted">
                            {m.noMatch}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          <div className="stack">
            <section className="card" aria-labelledby="ex-title" data-testid="examples-card">
              <div className="card-head">
                <Users size={14} />
                <h2 id="ex-title">{m.examplesTitle}</h2>
              </div>
              <div className="card-body">
                <p className="small muted">{m.examplesHint}</p>
                <ul className="example-list">
                  {EXAMPLE_PEOPLE.map((e) => {
                    const alias = exampleAlias(e, locale);
                    return (
                      <li key={e.id}>
                        <input type="checkbox" aria-label={m.exampleCompare(alias)} checked={compareSel.ids.includes(e.id)} onChange={() => compareSel.toggle(e.id)} />
                        <button type="button" className="link-btn" aria-label={m.exampleOpen(alias)} title={m.openInStudio} onClick={() => openExample(e)}>
                          {alias}
                        </button>
                        <span className="small muted">{m.exampleSizes(formatLength(e.lengthMm, unit), formatLength(e.girthMm, unit))}</span>
                      </li>
                    );
                  })}
                </ul>
                <div className="field-label" style={{ marginTop: 10 }}>
                  {m.examplePairs}
                </div>
                <div className="stack" style={{ gap: 6 }}>
                  {quickSets.map((q) => (
                    <button key={q.label} type="button" className="btn btn-sm" onClick={() => runQuickSet(q)}>
                      <Columns2 size={14} /> {q.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>
            <section className="card" aria-labelledby="ref-title">
              <div className="card-head">
                <h2 id="ref-title">{m.referenceTitle}</h2>
              </div>
              <div className="card-body">
                <p className="small muted">{m.referenceHint}</p>
                {PRESETS.filter((p) => p.kind === 'reference').map((p) => {
                  const text = presetText(p, locale);
                  return (
                    <button key={p.id} type="button" className="list-btn" onClick={() => openPreset(p.id)}>
                      <strong>{text.label}</strong>
                      <span className="small muted">{text.description}</span>
                    </button>
                  );
                })}
              </div>
            </section>
            <section className="card" aria-labelledby="hist-title">
              <div className="card-head">
                <History size={14} />
                <h2 id="hist-title">{m.historyTitle}</h2>
              </div>
              <div className="card-body">
                {(history ?? []).length === 0 && <p className="small muted">{m.historyEmpty}</p>}
                <ul className="history">
                  {(history ?? []).map((h) => (
                    <li key={h.id}>
                      <span>{m.historyKind[h.kind]}</span>
                      <strong>{h.label}</strong>
                      <time className="faint small" dateTime={h.at}>
                        {formatDate(h.at, tag, true)}
                      </time>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </div>
        </div>
      </div>

      <Dialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        title={m.deleteTitle}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setToDelete(null)}>
              {t.common.cancel}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              data-testid="confirm-delete-profile"
              onClick={async () => {
                if (!toDelete) return;
                await deleteProfile(toDelete.id);
                if (useEditor.getState().profileId === toDelete.id) useEditor.setState({ profileId: null, savedSnapshot: null });
                setSelected((s) => s.filter((x) => x !== toDelete.id));
                toast.success(m.deleted(toDelete.alias));
                setToDelete(null);
              }}
            >
              {t.common.delete}
            </button>
          </>
        }
      >
        <p>{m.deleteBody(toDelete?.alias ?? '')}</p>
      </Dialog>

      <Dialog
        open={!!toRename}
        onClose={() => setToRename(null)}
        title={m.renameTitle}
        footer={
          <button
            type="button"
            className="btn btn-primary"
            disabled={!newAlias.trim()}
            onClick={async () => {
              if (!toRename) return;
              await renameProfile(toRename.id, newAlias);
              if (useEditor.getState().profileId === toRename.id) useEditor.getState().setAlias(newAlias.trim());
              setToRename(null);
            }}
          >
            {t.common.save}
          </button>
        }
      >
        <div className="field">
          <label className="field-label" htmlFor="rename">
            {m.aliasLabel}
          </label>
          <input id="rename" className="input" maxLength={60} value={newAlias} onChange={(e) => setNewAlias(e.target.value)} />
        </div>
      </Dialog>
      <PublishCardDialog open={publishId !== null} onClose={() => setPublishId(null)} {...(publishId ? { initialSource: publishId } : {})} />
    </>
  );
}
