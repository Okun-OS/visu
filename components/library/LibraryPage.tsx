'use client';
import { Columns2, Copy, FolderOpen, History, Pencil, Search, Star, Trash2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { PRESETS, defaultContent } from '@/domain/measurement/defaults';
import type { Profile, Provenance, PenileState } from '@/domain/measurement/schema';
import { formatLength, lengthUnitFor } from '@/domain/units';
import { PageHeader } from '@/components/shell/PageHeader';
import { Dialog } from '@/components/ui/Dialog';
import { ProvenanceBadge } from '@/components/ui/ProvenanceBadge';
import { toast } from '@/components/ui/toast';
import { DataTransfer } from '@/components/data/DataTransfer';
import { PROVENANCE_LABEL, STATE_LABEL } from '@/components/model/labels';
import { useEditor } from '@/state/editor';
import { useSettings } from '@/state/settings';
import { recordHistory, listHistory } from '@/storage/history';
import { deleteProfile, duplicateProfile, listProfiles, renameProfile, toggleFavorite } from '@/storage/profiles';
import { useCompareSelection } from '@/state/compare';

type SortKey = 'updated' | 'alias' | 'length';

export function LibraryPage() {
  const router = useRouter();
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

  const list = useMemo(() => {
    const term = q.trim().toLocaleLowerCase('de');
    const out = (profiles ?? []).filter(
      (p) =>
        (!term || p.alias.toLocaleLowerCase('de').includes(term) || p.tags.some((t) => t.toLocaleLowerCase('de').includes(term))) &&
        (prov === 'all' || p.provenance === prov) &&
        (state === 'all' || p.measurementProtocol.state === state) &&
        (!favOnly || p.favorite),
    );
    return out.sort((a, b) =>
      sort === 'alias' ? a.alias.localeCompare(b.alias, 'de') : sort === 'length' ? b.measurements.lengthMm - a.measurements.lengthMm : b.updatedAt.localeCompare(a.updatedAt),
    );
  }, [profiles, q, prov, state, favOnly, sort]);

  const open = async (p: Profile) => {
    load(p);
    await recordHistory({ kind: 'profile-opened', refId: p.id, label: p.alias });
    router.push('/');
  };

  const openPreset = (presetId: string) => {
    const preset = PRESETS.find((x) => x.id === presetId);
    if (!preset) return;
    useEditor.getState().startDraft(preset.apply(defaultContent()), preset.label);
    router.push('/');
  };

  const toggleSel = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <>
      <PageHeader title="Library" subtitle={`${profiles?.length ?? 0} lokale Profile`} />
      <div className="page">
        <div className="library-layout">
          <section className="card" aria-labelledby="lib-title">
            <div className="card-head">
              <h2 id="lib-title">Profile</h2>
              <span className="spacer" />
              <DataTransfer kind="profiles" {...(selected.length ? { profileIds: selected } : {})} />
            </div>
            <div className="card-body">
              <div className="row filters">
                <div className="search">
                  <Search size={15} aria-hidden />
                  <input className="input" placeholder="Suchen (Alias, Tag)" aria-label="Profile durchsuchen" value={q} onChange={(e) => setQ(e.target.value)} />
                </div>
                <select className="select input" style={{ width: 'auto' }} aria-label="Herkunft filtern" value={prov} onChange={(e) => setProv(e.target.value as Provenance | 'all')}>
                  <option value="all">Alle Herkünfte</option>
                  {(Object.keys(PROVENANCE_LABEL) as Provenance[]).map((k) => (
                    <option key={k} value={k}>
                      {PROVENANCE_LABEL[k]}
                    </option>
                  ))}
                </select>
                <select className="select input" style={{ width: 'auto' }} aria-label="Zustand filtern" value={state} onChange={(e) => setState(e.target.value as PenileState | 'all')}>
                  <option value="all">Alle Zustände</option>
                  {(Object.keys(STATE_LABEL) as PenileState[]).map((k) => (
                    <option key={k} value={k}>
                      {STATE_LABEL[k]}
                    </option>
                  ))}
                </select>
                <select className="select input" style={{ width: 'auto' }} aria-label="Sortierung" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                  <option value="updated">Zuletzt geändert</option>
                  <option value="alias">Name</option>
                  <option value="length">Länge</option>
                </select>
                <button type="button" className="btn btn-icon" aria-pressed={favOnly} aria-label="Nur Favoriten" title="Nur Favoriten" onClick={() => setFavOnly((v) => !v)}>
                  <Star size={15} fill={favOnly ? 'currentColor' : 'none'} />
                </button>
              </div>

              {selected.length > 0 && (
                <div className="callout info row">
                  <span>{selected.length} ausgewählt</span>
                  <span className="spacer" />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      compareSel.set(selected.slice(0, 8));
                      router.push('/compare/');
                    }}
                  >
                    <Columns2 size={14} /> Vergleichen
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSelected([])}>
                    Auswahl aufheben
                  </button>
                </div>
              )}

              {profiles && profiles.length === 0 ? (
                <div className="empty">
                  <FolderOpen size={28} />
                  <p>Noch keine Profile gespeichert.</p>
                  <p className="small">Erstelle ein Modell im Studio und speichere es lokal – oder importiere eine Sicherung.</p>
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="table" data-testid="profile-table">
                    <thead>
                      <tr>
                        <th style={{ width: 32 }}>
                          <span className="sr-only">Auswahl</span>
                        </th>
                        <th>Name</th>
                        <th>Herkunft</th>
                        <th>Zustand</th>
                        <th className="num">Länge</th>
                        <th className="num">Umfang Mitte</th>
                        <th>Geändert</th>
                        <th className="num">Aktionen</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <input type="checkbox" aria-label={`${p.alias} auswählen`} checked={selected.includes(p.id)} onChange={() => toggleSel(p.id)} />
                          </td>
                          <td>
                            <button type="button" className="link-btn" onClick={() => open(p)} title="Im Studio öffnen">
                              {p.favorite && <Star size={12} fill="currentColor" className="fav" />} {p.alias}
                            </button>
                          </td>
                          <td>
                            <ProvenanceBadge provenance={p.provenance} />
                          </td>
                          <td>{STATE_LABEL[p.measurementProtocol.state]}</td>
                          <td className="num">{formatLength(p.measurements.lengthMm, unit)}</td>
                          <td className="num">{p.measurements.circumferenceMidMm !== undefined ? formatLength(p.measurements.circumferenceMidMm, unit) : '–'}</td>
                          <td className="small muted">{new Date(p.updatedAt).toLocaleDateString('de-DE')}</td>
                          <td className="num">
                            <div className="row" style={{ justifyContent: 'flex-end', gap: 2, flexWrap: 'nowrap' }}>
                              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`${p.alias} öffnen`} title="Im Studio öffnen" onClick={() => open(p)}>
                                <FolderOpen size={14} />
                              </button>
                              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`${p.alias} als Favorit markieren`} aria-pressed={p.favorite} title="Favorit" onClick={() => toggleFavorite(p.id)}>
                                <Star size={14} fill={p.favorite ? 'currentColor' : 'none'} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon btn-sm"
                                aria-label={`${p.alias} umbenennen`}
                                title="Umbenennen"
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
                                aria-label={`${p.alias} duplizieren`}
                                title="Duplizieren"
                                onClick={async () => {
                                  const c = await duplicateProfile(p.id);
                                  if (c) toast.success(`Kopie „${c.alias}“ erstellt.`);
                                }}
                              >
                                <Copy size={14} />
                              </button>
                              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`${p.alias} löschen`} title="Löschen" onClick={() => setToDelete(p)}>
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {list.length === 0 && (profiles?.length ?? 0) > 0 && (
                        <tr>
                          <td colSpan={8} className="muted">
                            Keine Profile entsprechen dem Filter.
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
            <section className="card" aria-labelledby="ref-title">
              <div className="card-head">
                <h2 id="ref-title">Referenzmodelle</h2>
              </div>
              <div className="card-body">
                <p className="small muted">Mittelwerte aus zitierten Studien als Ausgangspunkt (öffnet einen neuen Entwurf im Studio).</p>
                {PRESETS.filter((p) => p.kind === 'reference').map((p) => (
                  <button key={p.id} type="button" className="list-btn" onClick={() => openPreset(p.id)}>
                    <strong>{p.label}</strong>
                    <span className="small muted">{p.description}</span>
                  </button>
                ))}
              </div>
            </section>
            <section className="card" aria-labelledby="hist-title">
              <div className="card-head">
                <History size={14} />
                <h2 id="hist-title">Verlauf</h2>
              </div>
              <div className="card-body">
                {(history ?? []).length === 0 && <p className="small muted">Noch kein Verlauf.</p>}
                <ul className="history">
                  {(history ?? []).map((h) => (
                    <li key={h.id}>
                      <span>{h.kind === 'profile-saved' ? 'Gespeichert' : h.kind === 'profile-opened' ? 'Geöffnet' : 'Vergleich'}</span>
                      <strong>{h.label}</strong>
                      <time className="faint small">{new Date(h.at).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}</time>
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
        title="Profil löschen?"
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setToDelete(null)}>
              Abbrechen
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
                toast.success(`„${toDelete.alias}“ gelöscht.`);
                setToDelete(null);
              }}
            >
              Löschen
            </button>
          </>
        }
      >
        <p>
          „{toDelete?.alias}“ wird mit Verlauf und Verweisen in Vergleichen dauerhaft aus diesem Browser entfernt. Wettbewerbseinträge sind
          davon getrennt gespeichert und bleiben bestehen.
        </p>
      </Dialog>

      <Dialog
        open={!!toRename}
        onClose={() => setToRename(null)}
        title="Profil umbenennen"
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
            Speichern
          </button>
        }
      >
        <div className="field">
          <label className="field-label" htmlFor="rename">
            Alias (keine echten Namen nötig)
          </label>
          <input id="rename" className="input" maxLength={60} value={newAlias} onChange={(e) => setNewAlias(e.target.value)} />
        </div>
      </Dialog>
    </>
  );
}
