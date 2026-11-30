import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/context/AuthContext';
import PraktikanHome from '@/features/praktikan/components/praktikan-home';
import {
  PraktikanEmptyState,
  PraktikanErrorState,
  PraktikanInlineErrorBanner,
  PraktikanLoadingState,
  PraktikanOnlyScreen,
  PraktikanProfileErrorScreen,
} from '@/features/praktikan/components/praktikan-state-view';
import { usePraktikanSessions } from '@/features/praktikan/hooks/use-praktikan-sessions';
import { useMyAttendanceMap } from '@/features/praktikan/hooks/use-session-attendance';
import { isPraktikanRole } from '@/types/user';

export default function ScheduleScreen() {
  const {
    user,
    profile,
    role: authRole,
    status: authStatus,
    loading: authLoading,
    profileError,
  } = useAuth();

  if (authLoading || authStatus === 'loading') {
    return <PraktikanLoadingState fullScreen message="Memeriksa sesi akun..." />;
  }

  if (user && (profileError || !profile)) {
    return (
      <PraktikanProfileErrorScreen
        title="Beranda"
      />
    );
  }

  if (isPraktikanRole(authRole)) {
    return <PraktikanScheduleList />;
  }

  return <PraktikanOnlyScreen title="Beranda" message="Beranda ini menampilkan jadwal praktikum akun Praktikan." />;
}

function PraktikanScheduleList() {
  const {
    classes,
    sessions,
    totalClassCount,
    loading: sessionsLoading,
    error: sessionsError,
    retry: retrySessions,
  } = usePraktikanSessions();

  const sessionIds = useMemo(
    () => sessions.map((item) => item.id),
    [sessions],
  );

  const {
    attendanceBySessionId,
    error: attendanceError,
    retry: retryAttendance,
  } = useMyAttendanceMap(sessionIds);

  const showInitialLoading = sessionsLoading && sessions.length === 0;
  const showFatalError =
    Boolean(sessionsError) && sessions.length === 0 && !sessionsLoading;

  function renderEmptyState() {
    if (showInitialLoading) {
      return (
        <PraktikanLoadingState
          title="Memuat Jadwal"
          message="Mengambil data kelas dan sesi praktikum kamu..."
        />
      );
    }

    if (showFatalError && sessionsError) {
      return (
        <PraktikanErrorState
          title="Gagal Memuat Jadwal"
          message={sessionsError}
          onRetry={retrySessions}
        />
      );
    }

    if (totalClassCount === 0) {
      return (
        <PraktikanEmptyState
          title="Belum Ada Kelas"
          message="Belum ada kelas praktikum yang tersedia saat ini."
        />
      );
    }

    if (classes.length === 0) {
      return (
        <PraktikanEmptyState
          title="Belum Terdaftar di Kelas"
          message="Akunmu belum terdaftar sebagai peserta di kelas praktikum mana pun. Hubungi Asisten untuk ditambahkan ke daftar peserta."
        />
      );
    }

    return (
      <PraktikanEmptyState
        title="Belum Ada Sesi"
        message="Jadwal sesi praktikum untuk kelas kamu belum tersedia."
      />
    );
  }

  const banners =
    !showFatalError && sessions.length > 0 && (sessionsError || attendanceError) ? (
      <View style={styles.bannerStack}>
        {sessionsError ? (
          <PraktikanInlineErrorBanner
            title="Gagal Memperbarui Jadwal"
            message={sessionsError}
            onRetry={retrySessions}
          />
        ) : null}

        {attendanceError ? (
          <PraktikanInlineErrorBanner
            title="Gagal Memuat Status Presensi"
            message={attendanceError}
            onRetry={retryAttendance}
          />
        ) : null}
      </View>
    ) : null;

  return (
    <PraktikanHome
      sessions={showInitialLoading || showFatalError ? [] : sessions}
      attendanceBySessionId={attendanceBySessionId}
      banners={banners}
      emptyState={renderEmptyState()}
    />
  );
}

const styles = StyleSheet.create({
  bannerStack: {
    gap: 8,
  },
});
