import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import './globals.css';
import './styles/studio-person.css';
import './styles/compare-extra.css';
import './styles/commentary.css';
import './styles/statistics-dashboard.css';
import './styles/verification.css';
import './styles/community-verification.css';
import './styles/account.css';
import './styles/verification-promo.css';

export const metadata: Metadata = {
  title: { default: 'Visu', template: '%s · Visu' },
  description: 'Privater, lokaler anatomischer Mess- und Vergleichsvisualisierer für Erwachsene. Alle Daten bleiben auf diesem Gerät.',
  applicationName: 'Visu',
  robots: { index: false, follow: false },
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg' },
  referrer: 'no-referrer',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0b0e13' },
    { media: '(prefers-color-scheme: light)', color: '#f4f6f9' },
  ],
};

/** Setzt das Farbschema vor dem ersten Rendern (kein Aufblitzen). Liest nur die Theme-Einstellung. */
const themeScript = `(()=>{try{var s=JSON.parse(localStorage.getItem('visu-settings')||'{}');var t=(s.state&&s.state.theme)||'system';if(t==='system'){t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='dark'}})()`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="de" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
