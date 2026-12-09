'use client';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { checkCalibration, type CalibrationCheck, type DeviceContext } from '@/domain/calibration/calibration';
import { latestCalibration } from '@/storage/calibrations';
import { useLocale } from '@/i18n';
import type { Calibration } from '@/domain/calibration/calibration';

export function readDeviceContext(): DeviceContext {
  return {
    devicePixelRatio: window.devicePixelRatio || 1,
    screenWidth: window.screen?.width ?? 0,
    screenHeight: window.screen?.height ?? 0,
    viewportScale: window.visualViewport?.scale ?? 1,
  };
}

/** Aktuelle Kalibrierung und deren Gültigkeit; reagiert auf Zoom-/Bildschirmänderungen. */
export function useCalibration(): { calibration: Calibration | undefined; check: CalibrationCheck; ctx: DeviceContext | null } {
  const calibration = useLiveQuery(() => latestCalibration(), []);
  const locale = useLocale();
  const [ctx, setCtx] = useState<DeviceContext | null>(null);
  useEffect(() => {
    const update = () => setCtx(readDeviceContext());
    update();
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    const mq = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    mq.addEventListener?.('change', update);
    return () => {
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
      mq.removeEventListener?.('change', update);
    };
  }, []);
  const check = checkCalibration(calibration ?? null, ctx, locale);
  return { calibration, check, ctx };
}
