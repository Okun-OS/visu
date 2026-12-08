import type { Metadata } from 'next';
import { BodyPage } from '@/components/body/BodyPage';

export const metadata: Metadata = { title: 'Body' };

export default function Page() {
  return <BodyPage />;
}
