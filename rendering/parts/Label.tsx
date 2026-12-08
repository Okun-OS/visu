'use client';
/**
 * Beschriftung im 3D-Raum (DOM-Element), gerendert in eine stabile Ebene über der Leinwand.
 * Hintergrund: drei/Html verliert Inhalte, wenn sich sein Ziel-Element nach dem Mount ändert.
 * Ein festes Portal-Ziel vermeidet das.
 */
import { Html } from '@react-three/drei';
import { createContext, useContext, type ReactNode, type RefObject } from 'react';

export const LabelLayerContext = createContext<RefObject<HTMLDivElement | null> | null>(null);

export function Label({ position, children, testId }: { position: [number, number, number]; children: ReactNode; testId?: string }) {
  const layer = useContext(LabelLayerContext);
  return (
    <Html position={position} center zIndexRange={[20, 0]} {...(layer?.current ? { portal: layer as RefObject<HTMLElement> } : {})}>
      <div data-testid={testId}>{children}</div>
    </Html>
  );
}
