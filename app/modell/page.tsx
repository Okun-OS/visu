import type { Metadata } from 'next';
import { BuilderPage } from '@/components/builder/BuilderPage';

export const metadata: Metadata = { title: 'Build a model' };

/** „Modell bauen“: kostenlos und ohne Konto (Kontomodus); Entwurf getrennt vom Studio, nur in diesem Browser. */
export default function Page() {
  return <BuilderPage />;
}
