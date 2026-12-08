import type { Metadata } from 'next';
import { CompetitionsPage } from '@/components/competitions/CompetitionsPage';

export const metadata: Metadata = { title: 'Competitions' };

export default function Page() {
  return <CompetitionsPage />;
}
