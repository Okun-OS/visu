import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="page">
      <div className="empty">
        <h1>Seite nicht gefunden</h1>
        <Link href="/">Zum Studio</Link>
      </div>
    </div>
  );
}
