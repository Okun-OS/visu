'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useSettings } from '@/state/settings';
import { useT } from '@/i18n';

/** Öffnet das Studio in der Ganzkörperansicht mit den Körpereingaben (ersetzt die frühere Seite „Body“). */
export function BodyRedirect() {
  const router = useRouter();
  const t = useT();
  useEffect(() => {
    useSettings.getState().setStudioView('body');
    useSettings.getState().setStudioFilter('all');
    router.replace('/');
  }, [router]);
  return <p className="page muted">{t.common.loading}</p>;
}
