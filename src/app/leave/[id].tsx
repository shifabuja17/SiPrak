import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, StatusBar, StyleSheet, View } from 'react-native';

import { PAGE_BG } from '@/constants/colors';
import HistoryHeader from '@/features/praktikan/components/history-header';
import LeaveDetailView from '@/features/praktikan/components/leave-detail';
import { LeaveRequestSheet } from '@/features/praktikan/components/leave-request-sheet';
import {
  PraktikanErrorState,
  PraktikanLoadingState,
} from '@/features/praktikan/components/praktikan-state-view';
import { usePraktikanLeaveRequests } from '@/features/praktikan/hooks/use-praktikan-leave-requests';
import { useSessionAttendance } from '@/features/praktikan/hooks/use-session-attendance';
import { subscribeSessionById } from '@/features/praktikan/services/praktikan-sessions';
import type { PraktikanSession } from '@/features/praktikan/types';
import { showLeaveSubmitSuccessAlert } from '@/features/praktikan/utils/leave-feedback';

/**
 * Detail Pengajuan Izin Praktikan (frame Figma "DETAIL PENGAJUAN"). Tampilan ada di
 * `LeaveDetailView`; layar ini mengambil pengajuan, sesi, dan presensinya. Pengajuan yang
 * DITOLAK bisa diajukan ulang lewat bottom sheet yang sama dengan pengajuan baru.
 */

export default function LeaveDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const leaveId = (Array.isArray(id) ? id[0] : id)?.trim() ?? '';

  const {
    leaveRequests,
    leaveBySessionId,
    loading: leaveLoading,
    listError,
    submitting,
    submittingStep,
    submitError,
    submitLeaveRequest,
    clearSubmitError,
    retry: retryLeaves,
  } = usePraktikanLeaveRequests();

  const leave = leaveRequests.find((item) => item.id === leaveId) ?? null;
  const sessionId = leave?.sessionId ?? '';

  const [session, setSession] = useState<PraktikanSession | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sheetVisible, setSheetVisible] = useState(false);

  const {
    attendance,
    error: attendanceError,
    retry: retryAttendance,
  } = useSessionAttendance(sessionId || undefined);

  useEffect(() => {
    if (!sessionId) return;
    setSessionError(null);
    return subscribeSessionById(sessionId, setSession, (error) => setSessionError(error.message));
  }, [sessionId]);

  const goBack = () => (router.canGoBack() ? router.back() : router.navigate('/leave'));

  let content: ReactNode;
  if (leaveLoading && !leave) {
    content = <PraktikanLoadingState title="Memuat Pengajuan" message="Mengambil detail pengajuan izin kamu..." />;
  } else if (!leave) {
    content = listError ? (
      <PraktikanErrorState title="Gagal Memuat Izin" message={listError} onRetry={retryLeaves} />
    ) : (
      <PraktikanErrorState
        title="Pengajuan Tidak Ditemukan"
        message="Pengajuan izin ini tidak ada atau bukan milik akunmu."
        retryLabel="Kembali"
        onRetry={goBack}
      />
    );
  } else {
    // Ajukan Ulang hanya untuk izin yang ditolak; aktif selama sesi belum selesai dan belum hadir.
    const canResubmit = leave.status === 'ditolak' && !!session && session.status !== 'ditutup' && !attendance;

    content = (
      <>
        <LeaveDetailView
          leave={leave}
          session={session}
          sessionError={sessionError}
          canResubmit={canResubmit}
          onResubmit={() => {
            clearSubmitError();
            setSheetVisible(true);
          }}
        />
        {session ? (
          <LeaveRequestSheet
            visible={sheetVisible}
            sessions={[session]}
            preselectedSession={session}
            attendanceBySessionId={attendance ? { [session.id]: attendance } : {}}
            leaveBySessionId={leaveBySessionId}
            submitting={submitting}
            submittingStep={submittingStep}
            error={submitError}
            attendanceError={attendanceError}
            onRetryData={retryAttendance}
            onClearError={clearSubmitError}
            onCancel={() => {
              if (!submitting) {
                clearSubmitError();
                setSheetVisible(false);
              }
            }}
            onSubmit={async (targetSessionId, alasan) => {
              const outcome = await submitLeaveRequest({ sessionId: targetSessionId, alasan });
              if (outcome.ok) {
                setSheetVisible(false);
                showLeaveSubmitSuccessAlert(outcome);
              }
              return outcome;
            }}
          />
        ) : null}
      </>
    );
  }

  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <HistoryHeader title="Detail Pengajuan" art="rectangles" onBack={goBack} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {content}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    backgroundColor: PAGE_BG,
    flex: 1,
  },
  content: {
    paddingBottom: 40,
    paddingHorizontal: 26,
    paddingTop: 22,
  },
});
