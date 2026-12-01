import { PillTabs, type PillTab } from '@/components/app-tabs';

const ASSISTANT_TABS: PillTab[] = [
  { name: 'index', path: '/assistant', icon: 'home', label: 'Beranda' },
  { name: 'praktikum', path: '/assistant/praktikum', icon: 'class', label: 'Praktikum & Praktikan' },
  { name: 'sesi', path: '/assistant/sesi', icon: 'session', label: 'Sesi & Presensi' },
  { name: 'maps', path: '/assistant/maps', icon: 'map', label: 'Peta' },
  { name: 'profile', path: '/assistant/profile', icon: 'profile', label: 'Profil' },
];

/**
 * Tab bar Asisten: pill melayang yang sama dengan Praktikan.
 * Beranda, Praktikum & Praktikan, Sesi & Presensi, Peta, Profil.
 */
export default function AssistantTabsLayout() {
  return <PillTabs tabs={ASSISTANT_TABS} />;
}
