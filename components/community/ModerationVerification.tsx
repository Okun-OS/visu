"use client";
/**
 * Moderation: Prüfwarteschlange der Verifizierung (ADR-0019). Das Foto wird erst auf Klick geladen und im Browser mit
 * dem eigenen privaten Schlüssel entschlüsselt; angezeigt auf einem Canvas mit Skalenmarken, Messpunkten und einem
 * Wasserzeichen (Pseudonym, Zeit). Kein Herunterladen-Knopf, kein Speichern. Nach der Entscheidung werden die
 * entschlüsselten Bytes überschrieben; der Server löscht Foto und Schlüssel.
 */
import {
  AlertTriangle,
  BadgeCheck,
  Eye,
  ShieldAlert,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ModVerificationItem } from "@/domain/online/contract";
import { formatLength, lengthUnitFor } from "@/domain/units";
import type { PhotoMeasurement } from "@/domain/verification/types";
import { useT } from "@/i18n";
import { useApi, useAsync } from "@/online/hooks";
import { useOnline } from "@/online/session";
import { openSubmission, type OpenedSubmission } from "@/online/verification";
import { useSettings } from "@/state/settings";
import {
  ConfirmDialog,
  LoadState,
  Pager,
  UserName,
  useAction,
  useDateFormat,
  useTC,
} from "./common";
import { UnlockPrompt } from "./UnlockPrompt";
import {
  drawOverlay,
  drawWatermark,
  overlayGeometry,
} from "./verificationOverlay";

function useMm(): (mm: number) => string {
  const unit = lengthUnitFor(useSettings((s) => s.unitSystem));
  return (mm) => formatLength(mm, unit);
}

export function VerificationQueuePanel() {
  const tc = useTC();
  const tv = tc.verification;
  const api = useApi();
  const me = useOnline((s) => s.me);
  const privateKey = useOnline((s) => s.privateKey);
  const verified = me?.age?.verified === true;
  const [page, setPage] = useState(1);
  // Ohne echte Altersbestätigung liefert der Server nur Körpergrößen-Einreichungen
  const list = useAsync(api ? () => api.modVerifications(page) : null, [
    api,
    page,
  ]);
  const [opened, setOpened] = useState<OpenedSubmission | null>(null);
  const [busy, run] = useAction();

  const close = () => {
    // Entschlüsselte Bytes überschreiben, bevor sie verworfen werden
    opened?.image.fill(0);
    setOpened(null);
  };

  return (
    <section
      className="card"
      aria-labelledby="mod-verify-h"
      data-testid="mod-verification"
    >
      <div className="card-head">
        <h2 id="mod-verify-h">{tv.mod.heading}</h2>
      </div>
      <div className="card-body stack">
        <p className="small muted">{tv.mod.intro}</p>
        {!verified && (
          <div
            className="callout info small"
            data-testid="mod-verification-needs-age"
          >
            <AlertTriangle size={16} /> <span>{tv.mod.needsAge}</span>
          </div>
        )}
        {!privateKey && <UnlockPrompt compact />}
        {opened && me && (
          <ReviewPanel
            opened={opened}
            busy={busy}
            onClose={close}
            onDecide={async (decision, reason) => {
              if (!api) return;
              const done =
                decision === "approve"
                  ? tv.mod.approved
                  : decision === "reject"
                    ? tv.mod.rejected
                    : tv.mod.minorDone;
              const r = await run(
                () =>
                  api.modVerificationDecide(opened.detail.id, {
                    decision,
                    reason,
                  }),
                done,
              );
              if (r.ok) {
                close();
                list.reload();
              }
            }}
          />
        )}
        <LoadState
          loading={list.loading && !list.data}
          error={list.error}
          onRetry={list.reload}
        />
        {list.data && list.data.items.length === 0 && (
          <p className="small muted">{tv.mod.empty}</p>
        )}
        <ul className="plain-list stack" data-testid="mod-verification-queue">
          {list.data?.items.map((item) => (
            <QueueItem
              key={item.id}
              item={item}
              disabled={busy || !privateKey || opened !== null}
              onOpen={async () => {
                if (!api || !privateKey || !me) return;
                // Fehler (auch Entschlüsselung) meldet useAction
                const r = await run(() =>
                  openSubmission(api, privateKey, me.user.id, item.id),
                );
                if (r.ok) setOpened(r.value);
              }}
            />
          ))}
        </ul>
        {list.data && (
          <Pager page={page} hasMore={list.data.hasMore} onChange={setPage} />
        )}
      </div>
    </section>
  );
}

function ProtocolLine({
  item,
}: {
  item: Pick<ModVerificationItem, "protocol">;
}) {
  const t = useT();
  if (!item.protocol) return null;
  return (
    <span className="small muted">
      {t.enums.state[item.protocol.state]}
      {item.protocol.lengthReference !== "unknown"
        ? ` · ${t.enums.lengthRef[item.protocol.lengthReference]}`
        : ""}
    </span>
  );
}

function QueueItem({
  item,
  disabled,
  onOpen,
}: {
  item: ModVerificationItem;
  disabled: boolean;
  onOpen: () => void;
}) {
  const tv = useTC().verification;
  const fmt = useDateFormat();
  const mm = useMm();
  return (
    <li
      className="verify-item"
      data-testid={`mod-verification-item-${item.id}`}
    >
      <div className="row" style={{ gap: 6 }}>
        <strong>{tv.kinds[item.kind]}</strong>
        <span className="mono">{mm(item.valueMm)}</span>
        <ProtocolLine item={item} />
        <span className="spacer" />
        {item.canDecrypt ? (
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={disabled}
            onClick={onOpen}
            data-testid={`mod-verification-open-${item.id}`}
          >
            <Eye size={13} /> {tv.mod.open}
          </button>
        ) : (
          <span className="small muted">{tv.mod.notForYou}</span>
        )}
      </div>
      <div className="small muted">
        {tv.mod.owner}: <UserName user={item.owner} /> · {tv.mod.submittedAt}:{" "}
        {fmt(item.createdAt)} · {tv.mod.expiresAt}: {fmt(item.expiresAt)}
      </div>
    </li>
  );
}

function ReviewPanel({
  opened,
  busy,
  onClose,
  onDecide,
}: {
  opened: OpenedSubmission;
  busy: boolean;
  onClose: () => void;
  onDecide: (decision: "approve" | "reject" | "minor", reason: string) => void;
}) {
  const tc = useTC();
  const tv = tc.verification;
  const me = useOnline((s) => s.me)!;
  const fmt = useDateFormat();
  const mm = useMm();
  const id = useId();
  const d = opened.detail;
  const [reason, setReason] = useState("");
  const [minorOpen, setMinorOpen] = useState(false);
  const computed = useMemo(
    () =>
      overlayGeometry(
        d.measurement,
        d.measurement.image.width,
        d.measurement.image.height,
      ).measuredMm,
    [d.measurement],
  );
  // Zeitpunkt des Öffnens im Wasserzeichen (fest für diese Ansicht)
  const [openedAt] = useState(() => new Date().toISOString());
  const watermark = tv.mod.watermark(me.user.pseudonym, fmt(openedAt));
  return (
    <div className="verify-review stack" data-testid="mod-verification-review">
      <div className="row" style={{ gap: 6 }}>
        <strong>{tv.kinds[d.kind]}</strong>
        <span className="small muted">
          {tv.mod.owner}: <UserName user={d.owner} />
        </span>
        <span className="spacer" />
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onClose}
          data-testid="mod-verification-close"
        >
          <X size={14} /> {tv.mod.close}
        </button>
      </div>
      <VerificationPhoto
        image={opened.image}
        measurement={d.measurement}
        watermark={watermark}
        scaleLabel={tv.mod.scale(mm(d.measurement.scale.distanceMm))}
        valueLabel={mm(d.valueMm)}
        ariaLabel={tv.mod.photoAria(tv.kinds[d.kind])}
      />
      <dl className="kv">
        <dt>{tv.mod.claimed}</dt>
        <dd className="mono" data-testid="mod-verification-claimed">
          {mm(d.valueMm)} <ProtocolLine item={d} />
        </dd>
        {computed !== null && (
          <>
            <dt>{tv.mod.computed}</dt>
            <dd className="mono">{mm(computed)}</dd>
          </>
        )}
        <dt>{tv.mod.captured}</dt>
        <dd>
          {fmt(d.measurement.capturedAt)} ·{" "}
          {d.measurement.liveCapture
            ? tv.verify.liveCapture
            : tv.verify.fromGallery}
        </dd>
      </dl>
      {d.measurement.warnings.length > 0 && (
        <div className="small text-warning">
          {tv.verify.warnings}: {d.measurement.warnings.join(" · ")}
        </div>
      )}
      <div className="field">
        <label className="field-label" htmlFor={`${id}-r`}>
          {tv.mod.reasonLabel}
        </label>
        <input
          id={`${id}-r`}
          className="input"
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          data-testid="mod-verification-reason"
        />
      </div>
      <div className="row" style={{ gap: 6 }}>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => onDecide("approve", reason.trim())}
          data-testid="mod-verification-approve"
        >
          <BadgeCheck size={15} /> {tv.mod.approve}
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy || reason.trim().length < 3}
          onClick={() => onDecide("reject", reason.trim())}
          data-testid="mod-verification-reject"
        >
          <XCircle size={15} /> {tv.mod.reject}
        </button>
        <span className="spacer" />
        <button
          type="button"
          className="btn btn-danger"
          disabled={busy}
          onClick={() => setMinorOpen(true)}
          data-testid="mod-verification-minor"
        >
          <ShieldAlert size={15} /> {tv.mod.minor}
        </button>
      </div>
      <ConfirmDialog
        open={minorOpen}
        title={tv.mod.minorTitle}
        confirmLabel={tv.mod.minorConfirm}
        danger
        busy={busy}
        testId="mod-verification-minor-confirm"
        onClose={() => setMinorOpen(false)}
        onConfirm={() => {
          setMinorOpen(false);
          onDecide("minor", reason.trim());
        }}
      >
        <p>{tv.mod.minorText}</p>
      </ConfirmDialog>
    </div>
  );
}

/**
 * Entschlüsseltes Foto auf einem Canvas: Bild, Überlagerung und Wasserzeichen in denselben Pixeln. Kein `<img>` und
 * keine Objekt-URL; Kontextmenü und Ziehen sind abgeschaltet (ein Bildschirmfoto bleibt möglich – das Wasserzeichen
 * benennt dann die prüfende Person).
 */
function VerificationPhoto({
  image,
  measurement,
  watermark,
  scaleLabel,
  valueLabel,
  ariaLabel,
}: {
  image: Uint8Array<ArrayBuffer>;
  measurement: PhotoMeasurement;
  watermark: string;
  scaleLabel: string;
  valueLabel: string;
  ariaLabel: string;
}) {
  const tv = useTC().verification;
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || typeof createImageBitmap !== "function") return;
    let alive = true;
    let bitmap: ImageBitmap | null = null;
    createImageBitmap(new Blob([image], { type: "image/jpeg" }))
      .then((b) => {
        bitmap = b;
        if (!alive) return;
        canvas.width = b.width;
        canvas.height = b.height;
        const g = canvas.getContext("2d");
        if (!g) return;
        g.drawImage(b, 0, 0);
        drawOverlay(g, overlayGeometry(measurement, b.width, b.height), {
          scale: scaleLabel,
          value: valueLabel,
        });
        drawWatermark(g, watermark, b.width, b.height);
      })
      .catch(() => alive && setFailed(true))
      .finally(() => {
        bitmap?.close();
        bitmap = null;
      });
    return () => {
      alive = false;
      // Pixel verwerfen
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [image, measurement, watermark, scaleLabel, valueLabel]);
  if (failed) {
    return (
      <div className="callout danger small" role="alert">
        {tv.mod.decryptFailed}
      </div>
    );
  }
  return (
    <div className="verify-photo-wrap">
      <canvas
        ref={ref}
        className="verify-photo"
        role="img"
        aria-label={ariaLabel}
        draggable={false}
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
        data-testid="mod-verification-photo"
      />
    </div>
  );
}
