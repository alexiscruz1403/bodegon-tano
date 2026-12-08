import type { Metadata } from 'next';
import { DashboardView } from './dashboard-view';

export const metadata: Metadata = { title: 'Resumen' };

export default function Page() {
  return <DashboardView />;
}
