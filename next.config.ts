import type { NextConfig } from 'next';

/**
 * Statischer Export (ADR-0002): Die App läuft vollständig im Browser,
 * ohne Server, ohne Telemetrie. Alle Daten bleiben lokal (IndexedDB).
 */
const nextConfig: NextConfig = {
  output: 'export',
  reactStrictMode: true,
  poweredByHeader: false,
  trailingSlash: true,
  images: { unoptimized: true },
  productionBrowserSourceMaps: false,
};

export default nextConfig;
