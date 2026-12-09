import type { Metadata } from 'next';
import { BodyRedirect } from '@/components/studio/BodyRedirect';

export const metadata: Metadata = { title: 'Studio' };

/** Frühere Seite „Body“: Körperdaten sind jetzt Teil des Studios (ganze Person). Alte Links führen dorthin. */
export default function Page() {
  return <BodyRedirect />;
}
