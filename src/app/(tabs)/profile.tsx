import ProfileView from '@/components/profile/profile-view';
import { usePraktikanSessions } from '@/features/praktikan/hooks/use-praktikan-sessions';

/** Profil Praktikan: identitas + "Kelas yang Diikuti". */
export default function ProfileScreen() {
  const { classes, loading, error, retry } = usePraktikanSessions();
  return (
    <ProfileView
      classes={classes.map((item) => ({
        id: item.id,
        name: item.name ?? item.className ?? item.practicumName ?? 'Kelas Praktikum',
        code: item.code,
      }))}
      loading={loading}
      error={error}
      retry={retry}
      sectionTitle="Kelas yang Diikuti"
      loadingMessage="Memuat kelas praktikum kamu..."
      emptyMessage="Kamu belum terdaftar di kelas praktikum mana pun. Hubungi Asisten untuk ditambahkan."
    />
  );
}
