import ProfileView from '@/components/profile/profile-view';
import { classDisplayName } from '@/features/academic/mappers';
import { useAssistantSessions } from '@/features/assistant/state/assistant-sessions-context';

/** Profil Asprak: identitas + "Kelas yang Diampu" (tampilan sama dengan Praktikan). */
export default function AssistantProfileScreen() {
  const { classes, mataKuliahById, loading, error } = useAssistantSessions();
  return (
    <ProfileView
      classes={classes.map((kelas) => ({
        id: kelas.id,
        name: classDisplayName(mataKuliahById.get(kelas.mataKuliahId), kelas),
        code: kelas.kode,
      }))}
      loading={loading}
      error={error || null}
      sectionTitle="Kelas yang Diampu"
      loadingMessage="Memuat kelas yang kamu ampu..."
      emptyMessage="Kamu belum ditugaskan ke kelas mana pun. Hubungi Aslab untuk ditambahkan."
    />
  );
}
