import { PillTabs, type PillTab } from '@/components/app-tabs';

const ASLAB_TABS: PillTab[] = [
  { name: 'index', path: '/aslab', icon: 'home', label: 'Dashboard' },
  { name: 'classes', path: '/aslab/classes', icon: 'management', label: 'Manajemen' },
  { name: 'maps', path: '/aslab/maps', icon: 'map', label: 'Peta' },
  { name: 'profile', path: '/aslab/profile', icon: 'profile', label: 'Profil' },
];

/**
 * Tab bar Aslab: Dashboard, Manajemen, Peta Laboratorium, dan Profil.
 */
export default function AslabTabsLayout() {
  return <PillTabs tabs={ASLAB_TABS} />;
}
