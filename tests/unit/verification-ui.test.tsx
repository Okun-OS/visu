// @vitest-environment jsdom
/**
 * Oberfläche der Foto-Messung (jsdom): Kennzeichnung der Werte und vollständiger Ablauf
 * Foto → Maßstab → Messpunkte → Ergebnis → Übernehmen (Bildverarbeitung gemockt, da jsdom kein Canvas hat).
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultContent } from '@/domain/measurement/defaults';
import type { ProfileContent } from '@/domain/measurement/schema';
import { applyPhotoMeasurement, type EvidenceTarget } from '@/domain/verification/evidence';
import type { PhotoMeasurement } from '@/domain/verification/types';
import { EvidenceBadge } from '@/components/verification/EvidenceBadge';
import type * as ImageModule from '@/components/verification/image';
import { FieldEvidence } from '@/components/verification/FieldEvidence';
import { useEditor } from '@/state/editor';
import { usePhotoMeasurements } from '@/state/photoMeasurements';
import { useSettings } from '@/state/settings';

vi.mock('@/components/verification/image', async (orig) => {
  const actual = await orig<typeof ImageModule>();
  return {
    ...actual,
    // jsdom kann keine Bilder decodieren: feste Bildgröße 1000 × 1200 px
    reencodeImageFile: vi.fn(async () => ({ blob: new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }), width: 1000, height: 1200 })),
    canUseLiveCamera: () => false,
  };
});

const AT = '2026-12-10T09:30:00.000Z';
const m = (kind: PhotoMeasurement['kind'], valueMm: number): PhotoMeasurement => ({
  kind,
  valueMm,
  scale: { a: { x: 0, y: 0 }, b: { x: 0, y: 500 }, distanceMm: 1000 },
  points: [
    { x: 1, y: 0 },
    { x: 1, y: 400 },
  ],
  image: { width: 100, height: 600 },
  liveCapture: true,
  capturedAt: AT,
  warnings: [],
});

beforeAll(() => {
  const proto = HTMLDialogElement.prototype as unknown as { showModal?: () => void; close?: () => void };
  proto.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
});

beforeEach(() => {
  localStorage.clear();
  useSettings.getState().setLanguage('de');
  useEditor.getState().newDraft();
  usePhotoMeasurements.getState().clear();
});
afterEach(() => cleanup());

describe('Kennzeichnung der Werte', () => {
  const badge = (c: ProfileContent, target: EvidenceTarget) => {
    render(<EvidenceBadge content={c} target={target} unit="cm" testId="b" />);
    return screen.queryByTestId('b');
  };

  it('synthetisches Modell ohne Nachweis: keine Kennzeichnung', () => {
    expect(badge(defaultContent(), { kind: 'penisLength' })).toBeNull();
  });

  it('eigene Angabe: „Selbstangabe“; foto-gemessen mit Datum; veraltet nach Änderung; verifiziert', () => {
    const c = defaultContent();
    c.provenance = 'selfReported';
    expect(badge(c, { kind: 'penisLength' })?.textContent).toBe('Selbstangabe');
    cleanup();
    applyPhotoMeasurement(c, m('bodyHeight', 1780));
    expect(badge(c, { kind: 'bodyHeight' })?.textContent).toContain('foto-gemessen · 10.12.2026');
    cleanup();
    c.bodyParameters.heightMm = 1781;
    const outdated = badge(c, { kind: 'bodyHeight' });
    expect(outdated?.textContent).toContain('Foto-Messung veraltet');
    expect(outdated?.getAttribute('title')).toContain('178,0 cm');
    cleanup();
    c.verifications = [{ kind: 'bodyHeight', evidence: 'verified', valueMm: 1781, at: AT, by: 'mod-1' }];
    expect(badge(c, { kind: 'bodyHeight' })?.textContent).toContain('verifiziert · 10.12.2026');
  });
});

function Harness({ target }: { target: EvidenceTarget }) {
  const content = useEditor((s) => s.content);
  const update = useEditor((s) => s.update);
  return <FieldEvidence target={target} content={content} update={update} unitSystem="metric" />;
}

const press = (el: HTMLElement, key: string, times = 1, shiftKey = false) => {
  for (let i = 0; i < times; i++) fireEvent.keyDown(el, { key, shiftKey });
};

describe('Ablauf „Mit Foto messen“', () => {
  it('Anleitung mit Datenschutzhinweis; bei Penismaßen zusätzlicher Hinweis zu identifizierenden Merkmalen', () => {
    render(<Harness target={{ kind: 'penisLength' }} />);
    fireEvent.click(screen.getByTestId('photo-measure-penisLength'));
    expect(screen.getByTestId('photo-measure-dialog')).toBeTruthy();
    const privacy = screen.getByTestId('pm-privacy').textContent ?? '';
    expect(privacy).toContain('Das Foto bleibt auf diesem Gerät.');
    expect(privacy).toContain('ohne Metadaten');
    expect(privacy).toContain('kein Gesicht');
    expect(screen.getByRole('img', { name: /Lineal oben auf dem Schaft/ })).toBeTruthy();
    expect(screen.getByTestId('pm-file-camera').getAttribute('capture')).toBe('environment');
    expect(screen.getByTestId('pm-file-gallery').hasAttribute('capture')).toBe(false);
  });

  it('Körpergröße: Foto → Maßstab → Punkte → Ergebnis → Übernehmen (Editor, Nachweis, Sitzungsspeicher)', async () => {
    render(<Harness target={{ kind: 'bodyHeight' }} />);
    fireEvent.click(screen.getByTestId('photo-measure-bodyHeight'));
    const file = new File([new Uint8Array([1, 2, 3])], 'foto.jpg', { type: 'image/jpeg', lastModified: Date.now() });
    await act(async () => {
      fireEvent.change(screen.getByTestId('pm-file-camera'), { target: { files: [file] } });
    });
    const canvas = await screen.findByTestId('pm-canvas');
    expect(screen.getByTestId('pm-flow').getAttribute('data-step')).toBe('scale');

    // Maßstab: A in der Bildmitte (500, 600), B 500 px tiefer; Abstand 2 m
    press(canvas, 'ArrowUp');
    press(canvas, 'ArrowDown');
    press(canvas, 'ArrowDown', 50, true);
    fireEvent.click(screen.getByRole('button', { name: '2 m' }));
    expect((screen.getByTestId('pm-distance') as HTMLInputElement).value).toBe('200');
    fireEvent.click(screen.getByTestId('pm-next'));
    expect(screen.getByTestId('pm-flow').getAttribute('data-step')).toBe('points');

    // Punkte: Ferse (500, 600), Scheitel 450 px höher → 450 px × 4 mm/px = 1 800 mm
    press(canvas, 'ArrowUp');
    press(canvas, 'ArrowUp');
    press(canvas, 'ArrowUp', 45, true);
    expect(screen.getByTestId('pm-preview').textContent).toContain('180,0 cm');
    fireEvent.click(screen.getByTestId('pm-evaluate'));
    expect(screen.getByTestId('pm-result-value').textContent).toBe('180,0 cm');
    expect(screen.queryByTestId('pm-warnings')).toBeNull();

    fireEvent.click(screen.getByTestId('pm-apply'));
    const c = useEditor.getState().content;
    expect(c.bodyParameters.heightMm).toBe(1800);
    expect(c.verifications).toEqual([{ kind: 'bodyHeight', evidence: 'photo', valueMm: 1800, at: expect.any(String) }]);
    const items = usePhotoMeasurements.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0]!.measurement).toMatchObject({ kind: 'bodyHeight', valueMm: 1800, liveCapture: true, image: { width: 1000, height: 1200 } });
    expect(items[0]!.image.type).toBe('image/jpeg');
    expect(screen.queryByTestId('photo-measure-dialog')).toBeNull();
    expect(screen.getByTestId('evidence-bodyHeight').getAttribute('data-evidence')).toBe('photo');
    // Nichts davon im localStorage außer dem Studio-Entwurf (Wert + Nachweis, kein Foto)
    const stored = JSON.stringify({ ...localStorage });
    expect(stored).not.toMatch(/"points"|"scale"|image\/jpeg/);
  });

  it('Galerie-Foto gilt nicht als Live-Aufnahme → Hinweis im Ergebnis', async () => {
    render(<Harness target={{ kind: 'bodyHeight' }} />);
    fireEvent.click(screen.getByTestId('photo-measure-bodyHeight'));
    const file = new File([new Uint8Array([1])], 'alt.jpg', { type: 'image/jpeg', lastModified: Date.parse('2025-01-01T00:00:00Z') });
    await act(async () => {
      fireEvent.change(screen.getByTestId('pm-file-gallery'), { target: { files: [file] } });
    });
    const canvas = await screen.findByTestId('pm-canvas');
    press(canvas, 'ArrowUp');
    press(canvas, 'ArrowDown');
    press(canvas, 'ArrowDown', 50, true);
    fireEvent.click(screen.getByRole('button', { name: '2 m' }));
    fireEvent.click(screen.getByTestId('pm-next'));
    press(canvas, 'ArrowUp');
    press(canvas, 'ArrowUp');
    press(canvas, 'ArrowUp', 45, true);
    fireEvent.click(screen.getByTestId('pm-evaluate'));
    const warnings = screen.getByTestId('pm-warnings');
    expect(warnings.querySelector('[data-code="not-live"]')).toBeTruthy();
    fireEvent.click(screen.getByTestId('pm-discard'));
    expect(useEditor.getState().content.bodyParameters.heightMm).toBeUndefined();
    expect(usePhotoMeasurements.getState().items).toHaveLength(0);
  });
});
