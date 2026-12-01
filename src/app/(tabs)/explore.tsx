import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/context/AuthContext';
import { PillTabsBar } from '@/features/aslab-dashboard/components/dashboard-ui';
import BillsList from '@/features/payments/components/bills-list';
import { useMyFines } from '@/features/payments/hooks/use-my-fines';
import { PaymentError, payFine } from '@/features/payments/services/payment-api';
import type { Fine } from '@/features/payments/types';
import AttendanceHistory, { buildHistoryEntries } from '@/features/praktikan/components/attendance-history';
import {
  PraktikanErrorState,
  PraktikanInlineErrorBanner,
  PraktikanLoadingState,
  PraktikanOnlyScreen,
  PraktikanProfileErrorScreen,
} from '@/features/praktikan/components/praktikan-state-view';
import { usePraktikanLeaveRequests } from '@/features/praktikan/hooks/use-praktikan-leave-requests';
import { usePraktikanSessions } from '@/features/praktikan/hooks/use-praktikan-sessions';
import { useMyAttendanceMap } from '@/features/praktikan/hooks/use-session-attendance';
import { isPraktikanRole } from '@/types/user';

const TITLE = 'Presensi & Tagihan';

type Section = 'kehadiran' | 'tagihan';

/**
 * Tab Presensi & Tagihan Praktikan (Figma "PRESENSI & TAGIHAN"): sub-tab Kehadiran
 * (riwayat presensi) dan Tagihan (denda keterlambatan + pembayaran Midtrans).
 * `?tab=tagihan` langsung membuka Tagihan (deep link siprak://payments & notifikasi).
 */
export default function AttendanceHistoryScreen() {
  const { user, profile, role, status, loading, profileError } = useAuth();

  if (loading || status === 'loading') {
    return <PraktikanLoadingState fullScreen message="Memeriksa sesi akun..." />;
  }

  if (user && (profileError || !profile)) {
    return (
      <PraktikanProfileErrorScreen
        title={TITLE}
      />
    );
  }

  if (!isPraktikanRole(role)) {
    return (
      <PraktikanOnlyScreen title={TITLE} message="Halaman ini menampilkan riwayat kehadiran pribadi akun Praktikan." />
    );
  }

  return <PraktikanHistory />;
}

function PraktikanHistory() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [section, setSection] = useState<Section>(params.tab === 'tagihan' ? 'tagihan' : 'kehadiran');
  const [payingFineId, setPayingFineId] = useState<string | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const { fines, loading: finesLoading, error: finesError } = useMyFines();

  // Dibuka lagi lewat deep link / notifikasi saat tab sudah terpasang.
  useEffect(() => {
    if (params.tab === 'tagihan' || params.tab === 'kehadiran') setSection(params.tab);
  }, [params.tab]);

  const {
    sessions,
    loading: sessionsLoading,
    error: sessionsError,
    retry: retrySessions,
  } = usePraktikanSessions();

  const sessionIds = useMemo(() => sessions.map((item) => item.id), [sessions]);

  const {
    attendanceBySessionId,
    loading: attendanceLoading,
    error: attendanceError,
    retry: retryAttendance,
  } = useMyAttendanceMap(sessionIds);

  const {
    leaveBySessionId,
    loading: leaveLoading,
    listError: leaveError,
    retry: retryLeaves,
  } = usePraktikanLeaveRequests();

  const entries = useMemo(
    () => buildHistoryEntries(sessions, attendanceBySessionId, leaveBySessionId),
    [sessions, attendanceBySessionId, leaveBySessionId],
  );

  const loading =
    (sessionsLoading && sessions.length === 0) ||
    (sessions.length > 0 && (attendanceLoading || leaveLoading) && entries.length === 0);
  const fatalError = Boolean(sessionsError) && sessions.length === 0 && !sessionsLoading;
  const hasBanner =
    !fatalError && Boolean(attendanceError || leaveError || (sessionsError && sessions.length > 0));

  const banners = hasBanner ? (
    <>
      {sessionsError && sessions.length > 0 ? (
        <PraktikanInlineErrorBanner
          title="Gagal Memperbarui Sesi"
          message={sessionsError}
          onRetry={retrySessions}
        />
      ) : null}
      {attendanceError ? (
        <PraktikanInlineErrorBanner
          title="Gagal Memuat Presensi"
          message={attendanceError}
          onRetry={retryAttendance}
        />
      ) : null}
      {leaveError ? (
        <PraktikanInlineErrorBanner
          title="Gagal Memuat Status Izin"
          message={leaveError}
          onRetry={retryLeaves}
        />
      ) : null}
    </>
  ) : null;

  const placeholder = loading ? (
    <PraktikanLoadingState title="Memuat Riwayat" message="Mengambil riwayat kehadiran kamu..." />
  ) : fatalError && sessionsError ? (
    <PraktikanErrorState title="Gagal Memuat Riwayat" message={sessionsError} onRetry={retrySessions} />
  ) : null;

  const sessionsById = useMemo(() => Object.fromEntries(sessions.map((item) => [item.id, item])), [sessions]);

  const handlePay = async (fine: Fine, renew = false) => {
    setPayError(null);
    setPayingFineId(fine.id);
    try {
      await payFine(fine.id, renew);
    } catch (reason) {
      setPayError(reason instanceof PaymentError ? reason.message : 'Pembayaran belum bisa dimulai. Coba lagi.');
    } finally {
      setPayingFineId(null);
    }
  };

  const tabs = (
    <View style={styles.tabs}>
      <PillTabsBar<Section>
        options={[
          { key: 'kehadiran', label: 'Kehadiran' },
          { key: 'tagihan', label: 'Tagihan' },
        ]}
        value={section}
        onChange={setSection}
      />
    </View>
  );

  const showFinesBanner = Boolean(finesError) && fines.length > 0;
  const billsBanners =
    payError || showFinesBanner ? (
      <>
        {payError ? (
          <PraktikanInlineErrorBanner title="Pembayaran Gagal Dimulai" message={payError} />
        ) : null}
        {showFinesBanner && finesError ? (
          <PraktikanInlineErrorBanner title="Gagal Memperbarui Tagihan" message={finesError} />
        ) : null}
      </>
    ) : null;

  const billsPlaceholder =
    finesLoading && fines.length === 0 ? (
      <PraktikanLoadingState title="Memuat Tagihan" message="Mengambil tagihan denda kamu..." />
    ) : finesError && fines.length === 0 ? (
      <PraktikanErrorState title="Gagal Memuat Tagihan" message={finesError} />
    ) : null;

  return (
    <AttendanceHistory title={TITLE} tabs={tabs} entries={entries} banners={banners} placeholder={placeholder}>
      {section === 'tagihan' ? (
        <BillsList
          fines={fines}
          sessionsById={sessionsById}
          tabs={tabs}
          banners={billsBanners}
          placeholder={billsPlaceholder}
          payingFineId={payingFineId}
          onPay={(fine, renew) => void handlePay(fine, renew)}
        />
      ) : undefined}
    </AttendanceHistory>
  );
}

const styles = StyleSheet.create({
  tabs: {
    marginTop: 16,
    paddingHorizontal: 26,
  },
});
