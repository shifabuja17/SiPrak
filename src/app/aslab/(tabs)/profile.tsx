import { useMemo, useState } from 'react';

import ProfileView from '@/components/profile/profile-view';
import { useAcademicCatalog } from '@/features/academic/hooks/use-academic-catalog';

/**
 * Profil Aslab: tampilan sama dengan Praktikan & Asprak; daftarnya berisi laboratorium
 * (ruangan presensi) yang dikelola beserta jumlah kelas di tiap ruangan.
 */
export default function AslabProfileScreen() {
  const [retryKey, setRetryKey] = useState(0);
  const { rooms, classes, loading, error } = useAcademicCatalog(true, retryKey);

  const rows = useMemo(() => {
    const classCount = new Map<string, number>();
    classes.forEach((kelas) => classCount.set(kelas.labId, (classCount.get(kelas.labId) ?? 0) + 1));
    return [...rooms]
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
      .map((room) => ({ id: room.id, name: room.nama, code: `${classCount.get(room.id) ?? 0} kelas` }));
  }, [rooms, classes]);

  return (
    <ProfileView
      classes={rows}
      loading={loading}
      error={error || null}
      retry={() => setRetryKey((key) => key + 1)}
      sectionTitle="Laboratorium"
      loadingMessage="Memuat laboratorium..."
      emptyMessage="Belum ada laboratorium. Tambahkan lewat tab Manajemen."
    />
  );
}
