import { useMemo } from 'react';

import { useAuth } from '@/context/AuthContext';
import LeaveHistory, { buildLeaveEntries } from '@/features/praktikan/components/leave-history';
import {
  PraktikanEmptyState,
  PraktikanErrorState,
  PraktikanInlineErrorBanner,
  PraktikanLoadingState,
  PraktikanProfileErrorScreen,
} from '@/features/praktikan/components/praktikan-state-view';
import { usePraktikanLeaveRequests } from '@/features/praktikan/hooks/use-praktikan-leave-requests';
import { usePraktikanSessions } from '@/features/praktikan/hooks/use-praktikan-sessions';
import { Screen, ScreenTitle } from '@/features/praktikan/ui/praktikan-ui';
import { isPraktikanRole } from '@/types/user';

/**
 * Tab Pengajuan Izin Praktikan. Tampilan ada di `LeaveHistory`; layar ini mengambil
 * pengajuan izin dan sesinya. Pengajuan baru dilakukan dari halaman Detail Sesi, dan
 * pengajuan yang ditolak bisa diajukan ulang dari Detail Pengajuan.
 */
export default function LeaveScreen() {
  const { user, profile, role, status, loading, profileError } = useAuth();

  if (loading || status === 'loading') {
    return <PraktikanLoadingState fullScreen message="Memeriksa sesi akun..." />;
  }

  if (user && (profileError || !profile)) {
    return (
      <PraktikanProfileErrorScreen
        title="Pengajuan Izin"
        subtitle="Praktikum yang kamu ajukan izin beserta keputusan Asisten."
      />
    );
  }

  if (!isPraktikanRole(role)) {
    return (
      <Screen>
        <ScreenTitle title="Pengajuan Izin" />
        <PraktikanEmptyState
          title="Khusus Praktikan"
          message="Halaman ini menampilkan pengajuan izin pribadi akun Praktikan."
        />
      </Screen>
    );
  }

  return <PraktikanLeaveList />;
}

function PraktikanLeaveList() {
  const { sessions, error: sessionsError, retry: retrySessions } = usePraktikanSessions();
  const { leaveRequests, loading, listError, retry: retryLeaves } = usePraktikanLeaveRequests();

  const entries = useMemo(() => buildLeaveEntries(leaveRequests, sessions), [leaveRequests, sessions]);

  const initialLoading = loading && leaveRequests.length === 0;
  const fatalError = Boolean(listError) && leaveRequests.length === 0 && !loading;
  const hasBanner = (Boolean(listError) && !fatalError) || Boolean(sessionsError);

  const banners = hasBanner ? (
    <>
      {listError && !fatalError ? (
        <PraktikanInlineErrorBanner title="Gagal Memperbarui Izin" message={listError} onRetry={retryLeaves} />
      ) : null}
      {sessionsError ? (
        <PraktikanInlineErrorBanner
          title="Detail Sesi Belum Termuat"
          message={sessionsError}
          onRetry={retrySessions}
        />
      ) : null}
    </>
  ) : null;

  const placeholder = initialLoading ? (
    <PraktikanLoadingState title="Memuat Pengajuan" message="Mengambil pengajuan izin kamu..." />
  ) : fatalError && listError ? (
    <PraktikanErrorState title="Gagal Memuat Izin" message={listError} onRetry={retryLeaves} />
  ) : null;

  return <LeaveHistory entries={entries} banners={banners} placeholder={placeholder} />;
}
