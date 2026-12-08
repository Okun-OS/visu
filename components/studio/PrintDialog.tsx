'use client';
import { Download, Printer } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LengthUnit } from '@/domain/units';
import { Dialog } from '@/components/ui/Dialog';
import { silhouetteSvg, type SilhouetteItem } from '@/rendering/geometry/silhouette';

export function downloadText(filename: string, text: string, mime = 'application/json') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Druck-/SVG-Export in Originalgröße mit Kontrollmaßstab. */
export function PrintDialog({ open, onClose, items, unit }: { open: boolean; onClose: () => void; items: SilhouetteItem[]; unit: LengthUnit }) {
  const { svg, widthMm, heightMm } = useMemo(() => silhouetteSvg(items, unit), [items, unit]);
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', done);
    };
  }, [printing]);

  const landscape = widthMm > 190;
  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        title="Druck / SVG in Originalgröße"
        footer={
          <>
            <button type="button" className="btn" onClick={() => downloadText('visu-silhouette.svg', svg, 'image/svg+xml')}>
              <Download size={15} /> SVG herunterladen
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setPrinting(true)}>
              <Printer size={15} /> Drucken
            </button>
          </>
        }
      >
        <p className="small muted">
          Seitensilhouette in echten Millimetern ({widthMm} × {heightMm} mm). Beim Drucken „Tatsächliche Größe / 100 %“ wählen und danach
          den <strong>100-mm-Kontrollmaßstab</strong> mit einem Lineal prüfen.
          {landscape && ' Breite über 190 mm: Querformat verwenden.'}
        </p>
        <div className="print-preview" dangerouslySetInnerHTML={{ __html: svg.replace(/width="[\d.]+mm" height="[\d.]+mm"/, 'width="100%"') }} />
      </Dialog>
      {printing &&
        createPortal(
          <div id="print-root" dangerouslySetInnerHTML={{ __html: svg }} />,
          document.body,
        )}
    </>
  );
}
