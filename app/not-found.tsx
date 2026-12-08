'use client';
import Link from 'next/link';
import { useT } from '@/i18n';

export default function NotFound() {
  const t = useT();
  return (
    <div className="page">
      <div className="empty">
        <h1>{t.shell.notFound}</h1>
        <Link href="/">{t.shell.toStudio}</Link>
      </div>
    </div>
  );
}
