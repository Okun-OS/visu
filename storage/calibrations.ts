import { CalibrationSchema, type Calibration, type DeviceContext } from '@/domain/calibration/calibration';
import { createId } from '@/domain/id';
import { getDb } from './db';

export async function latestCalibration(): Promise<Calibration | undefined> {
  return getDb().calibrations.orderBy('timestamp').last();
}

export async function saveCalibration(pixelsPerMm: number, method: Calibration['method'], ctx: DeviceContext, now = new Date()): Promise<Calibration> {
  const cal = CalibrationSchema.parse({ id: createId(), pixelsPerMm, method, deviceContext: ctx, timestamp: now.toISOString() });
  await getDb().calibrations.put(cal);
  return cal;
}

export async function clearCalibrations(): Promise<void> {
  await getDb().calibrations.clear();
}
