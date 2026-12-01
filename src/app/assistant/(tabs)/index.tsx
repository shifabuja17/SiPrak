import { router } from 'expo-router';
import { useMemo } from 'react';

import { useAssistantSessions } from '@/features/assistant/state/assistant-sessions-context';
import PraktikanHome, { type AttendanceCount } from '@/features/praktikan/components/praktikan-home';
import type { PraktikanSession } from '@/features/praktikan/types';
import { EMPTY_CARD, EMPTY_TEXT } from '@/components/common/empty-card';
import { StyleSheet, Text, View } from 'react-native';

function openRecap(sessionId: string) {
  router.push({ pathname: '/assistant/session/[sessionId]', params: { sessionId } });
}

/**
 * Beranda Asprak: tampilan sama dengan beranda Praktikan, daftar "Sesi Praktikum" dari
 * kelas yang diampu. Kartu sesi berlangsung/selesai menampilkan jumlah hadir.
 */
export default function AssistantHomeScreen() {
  const { sessions, attendanceBySession, loading, error } = useAssistantSessions();

  const homeSessions = useMemo<PraktikanSession[]>(
    () =>
      sessions.map((session) => ({
        id: session.id,
        classId: session.classId,
        labId: session.labId ?? undefined,
        practicumName: session.practicumName,
        moduleTitle: session.moduleTitle,
        classRoom: session.classRoom,
        scheduleTime: session.scheduleTime,
        waktuMulai: session.waktuMulai,
        waktuSelesai: session.waktuSelesai,
        status: session.status,
        sessionNote: session.sessionNote,
      })),
    [sessions],
  );

  const attendanceCounts = useMemo(() => {
    const counts: Record<string, AttendanceCount> = {};
    for (const [sessionId, recap] of Object.entries(attendanceBySession)) {
      counts[sessionId] = { hadir: recap.filter((item) => item.hadir).length, total: recap.length };
    }
    return counts;
  }, [attendanceBySession]);

  const emptyMessage = loading
    ? 'Memuat sesi praktikum...'
    : error
      ? error
      : 'Belum ada sesi. Buat sesi di tab Sesi & Presensi.';

  return (
    <PraktikanHome
      sessions={homeSessions}
      asprak={{ attendanceCounts, onOpenSession: openRecap }}
      emptyState={
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>{emptyMessage}</Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  emptyCard: { ...EMPTY_CARD },
  emptyText: { ...EMPTY_TEXT },
});
