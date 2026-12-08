import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Visu – lokaler Mess- und Vergleichsvisualisierer',
    short_name: 'Visu',
    description: 'Privat, lokal, offline. Keine Registrierung, kein Tracking.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0b0e13',
    theme_color: '#0b0e13',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
