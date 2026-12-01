import { useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';

import { EMPTY_CARD, EMPTY_TEXT } from '@/components/common/empty-card';
import { PAGE_BG } from '@/constants/colors';
import { useAuth } from '@/context/AuthContext';
import { useAutoCloseSessions } from '@/features/academic/hooks/use-auto-close-sessions';
import { subscribeRoomLocation, type RoomLocation } from '@/features/academic/services/catalog-service';
import { isQrExpired, parseQrPayload } from '@/features/attendance-qr/qr-token';
import { useDeviceLocation } from '@/features/location/hooks/use-device-location';
import type { DeviceCoordinates } from '@/features/location/types';
import { checkWithinRadius, formatDistance } from '@/features/location/utils/geo';
import AttendanceResultModal, {
  type AttendanceResult,
} from '@/features/praktikan/components/attendance/attendance-result-modal';
import LocationCheckCard, {
  AttendanceActions,
  type LocationCheckState,
} from '@/features/praktikan/components/attendance/location-check-card';
import QrScannerModal from '@/features/praktikan/components/attendance/qr-scanner-modal';
import HistoryHeader from '@/features/praktikan/components/history-header';
import { LeaveRequestSheet } from '@/features/praktikan/components/leave-request-sheet';
import {
  DETAIL_COLORS as C,
  DetailHeading,
  detailStyles,
  InfoPill,
  PillStack,
  SessionHeading,
  SessionInfoPills,
} from '@/features/praktikan/components/session-detail-ui';
import {
  PraktikanEmptyState,
  PraktikanErrorState,
  PraktikanLoadingState,
} from '@/features/praktikan/components/praktikan-state-view';
import { usePraktikanLeaveRequests } from '@/features/praktikan/hooks/use-praktikan-leave-requests';
import { useSessionAttendance } from '@/features/praktikan/hooks/use-session-attendance';
import { isAttendancePresent } from '@/features/praktikan/services/praktikan-attendance';
import { subscribeSessionById } from '@/features/praktikan/services/praktikan-sessions';
import type { PraktikanSession } from '@/features/praktikan/types';
import { formatAttendanceTimeWIB } from '@/features/praktikan/utils/format';
import { showLeaveSubmitSuccessAlert } from '@/features/praktikan/utils/leave-feedback';
import { isPraktikanRole } from '@/types/user';

/** Lokasi yang lebih tua dari ini diambil ulang sebelum presensi dikirim. */
const LOCATION_MAX_AGE_MS = 60_000;

/**
 * Sesi & Presensi Praktikan (frame Figma "SESI & PRESENSI"). Presensi dilakukan dengan
 * memindai QR dari Asprak selama sesi dibuka, dengan syarat lokasi di dalam radius
 * presensi. Cek lokasi berjalan otomatis saat halaman dibuka (bila belum presensi) dan
 * bisa diulang lewat tombol Coba Lagi.
 */
export default function AttendanceScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const trimmedId = (Array.isArray(sessionId) ? sessionId[0] : sessionId)?.trim() ?? '';
  const { role, status: authStatus } = useAuth();

  if (authStatus === 'loading') {
    return <PraktikanLoadingState fullScreen message="Memeriksa akun..." />;
  }

  if (!isPraktikanRole(role)) {
    return (
      <Shell>
        <PraktikanEmptyState
          title="Khusus Praktikan"
          message="Halaman presensi hanya dapat digunakan oleh akun Praktikan."
          actionLabel="Kembali"
          onAction={goBack}
        />
      </Shell>
    );
  }

  return <AttendanceContent sessionId={trimmedId} />;
}

function goBack() {
  if (router.canGoBack()) router.back();
  else router.navigate('/');
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <HistoryHeader title="Sesi & Presensi" art="circles" onBack={goBack} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
    </View>
  );
}

function AttendanceContent({ sessionId }: { sessionId: string }) {
  const [session, setSession] = useState<PraktikanSession | null>(null);
  // Sesi yang lewat jam selesai ditutup otomatis walau halaman ini dibuka langsung.
  useAutoCloseSessions(session ? [session] : []);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const [lab, setLab] = useState<RoomLocation | null>(null);
  const [labLoading, setLabLoading] = useState(false);
  const [labError, setLabError] = useState<string | null>(null);

  const [scannerVisible, setScannerVisible] = useState(false);
  const [result, setResult] = useState<AttendanceResult | null>(null);
  const [leaveSheetVisible, setLeaveSheetVisible] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const {
    attendance,
    loading: attendanceLoading,
    error: submitError,
    submitAttendance,
    clearError,
  } = useSessionAttendance(sessionId);

  const { coords, loading: locating, error: locationError, refresh: refreshLocation } = useDeviceLocation();

  const {
    leaveBySessionId,
    submitting: leaveSubmitting,
    submittingStep: leaveSubmittingStep,
    submitError: leaveSubmitError,
    submitLeaveRequest,
    clearSubmitError: clearLeaveSubmitError,
  } = usePraktikanLeaveRequests();

  useEffect(() => {
    if (!sessionId) {
      setSession(null);
      setSessionLoading(false);
      setSessionError('ID sesi tidak valid.');
      return;
    }
    setSessionLoading(true);
    setSessionError(null);
    const unsubscribe = subscribeSessionById(
      sessionId,
      (next) => {
        setSession(next);
        setSessionError(null);
        setSessionLoading(false);
      },
      (err) => {
        setSessionError(err.message);
        setSessionLoading(false);
      },
    );
    return () => unsubscribe();
  }, [sessionId, retryNonce]);

  const labId = session?.labId ?? null;

  useEffect(() => {
    if (!labId) {
      setLab(null);
      setLabLoading(false);
      setLabError(null);
      return;
    }
    setLabLoading(true);
    setLabError(null);
    let unsubscribe: () => void;
    try {
      unsubscribe = subscribeRoomLocation(
        labId,
        (next) => {
          setLab(next);
          setLabError(null);
          setLabLoading(false);
        },
        (err) => {
          setLabError(err.message);
          setLabLoading(false);
        },
      );
    } catch (err) {
      setLab(null);
      setLabError(err instanceof Error ? err.message : 'Titik lokasi sesi tidak valid.');
      setLabLoading(false);
      return;
    }
    return () => unsubscribe();
  }, [labId, retryNonce]);

  const isOpen = session?.status === 'dibuka';
  // Ada dokumen presensi = sudah tercatat; hadir kecuali dikoreksi Asprak jadi tidak hadir.
  const recorded = attendance !== null;
  const attended = isAttendancePresent(attendance);
  const markedLeave = attendance?.status === 'izin';
  const markedAbsent = recorded && !attended && !markedLeave;

  // Cek lokasi otomatis sekali setiap halaman dibuka, selama belum presensi.
  const autoLocated = useRef(false);
  useEffect(() => {
    if (autoLocated.current) return;
    if (!isOpen || recorded || attendanceLoading || !lab) return;
    autoLocated.current = true;
    void refreshLocation();
  }, [isOpen, recorded, attendanceLoading, lab, refreshLocation]);

  if (sessionLoading && !session) {
    return <PraktikanLoadingState fullScreen message="Memuat informasi sesi..." />;
  }

  if (!session) {
    return (
      <Shell>
        {sessionError ? (
          <PraktikanErrorState
            title="Gagal Memuat Sesi"
            message={sessionError}
            onRetry={() => setRetryNonce((n) => n + 1)}
            secondaryActionLabel="Kembali"
            onSecondaryAction={goBack}
          />
        ) : (
          <PraktikanEmptyState
            title="Sesi Tidak Ditemukan"
            message="Data sesi praktikum tidak tersedia atau sudah dihapus."
            actionLabel="Kembali"
            onAction={goBack}
          />
        )}
      </Shell>
    );
  }

  const sessionLeave = leaveBySessionId[session.id] ?? null;
  const approvedLeave = sessionLeave?.status === 'diterima' ? sessionLeave : null;

  // ---------- Status presensi ----------
  let statusValue: string;
  let statusColor: string | undefined;
  if (attended) {
    statusValue = attendance?.isLate ? 'Hadir (Telat)' : isOpen ? 'Sudah Presensi' : 'Hadir';
    statusColor = C.green;
  } else if (markedAbsent) {
    statusValue = 'Tidak Hadir';
    statusColor = C.red;
  } else if (markedLeave || approvedLeave) {
    statusValue = 'Izin';
    statusColor = C.yellow;
  } else if (session.status === 'ditutup') {
    statusValue = 'Tidak Hadir';
    statusColor = C.red;
  } else if (session.status === 'dijadwalkan') {
    statusValue = 'Sesi Belum Dibuka';
    statusColor = C.muted;
  } else {
    statusValue = 'Belum Presensi';
  }

  // Koreksi Asprak (FR-16) menyimpan correctedBy; presensi QR oleh Praktikan sendiri.
  const attendanceBy = attendance?.correctedBy ? 'Asisten Praktikum' : 'Praktikan';
  const attendanceTime = attendance ? (attendance.correctedBy ? (attendance.correctedAt ?? attendance.waktu) : attendance.waktu) : null;
  const canAttend = isOpen && !recorded && !approvedLeave && !attendanceLoading;

  // ---------- Kartu Cek Lokasi ----------
  let locationState: LocationCheckState;
  if (labError || (!labLoading && !lab)) {
    locationState = {
      kind: 'error',
      message: labError ?? 'Titik lokasi sesi ini belum diatur asisten. Presensi belum dapat dilakukan.',
    };
  } else if (locating || labLoading || (!coords && !locationError)) {
    locationState = { kind: 'checking' };
  } else if (locationError) {
    locationState = {
      kind: 'error',
      message:
        locationError.reason === 'permission-denied' ||
        locationError.reason === 'permission-blocked' ||
        locationError.reason === 'services-disabled'
          ? locationError.message
          : 'Lokasi tidak dapat diperoleh.\nPastikan sinyal GPS baik lalu coba lagi.',
    };
  } else if (coords && lab) {
    const check = checkWithinRadius(coords, lab, lab.radius);
    locationState = check.withinRadius
      ? { kind: 'inside', latitude: coords.latitude, longitude: coords.longitude }
      : {
          kind: 'outside',
          latitude: coords.latitude,
          longitude: coords.longitude,
          distanceText: formatDistance(check.distance),
          radiusText: formatDistance(lab.radius),
        };
  } else {
    locationState = { kind: 'checking' };
  }

  const cameraEnabled = canAttend && locationState.kind === 'inside' && result === null;

  // Izin: pengajuan baru, ajukan ulang (ditolak), atau lihat pengajuan yang sedang diproses.
  const leavePending = sessionLeave?.status === 'menunggu';
  const showLeaveButton = !recorded && !approvedLeave && session.status !== 'ditutup';

  async function handleOpenCamera() {
    if (!cameraEnabled) return;
    let permission = cameraPermission;
    if (!permission?.granted) {
      permission = await requestCameraPermission();
    }
    if (!permission?.granted) {
      Alert.alert(
        'Izin Kamera Dibutuhkan',
        'Izinkan SiPrak mengakses kamera untuk memindai QR presensi dari asisten praktikum.',
        permission?.canAskAgain === false
          ? [
              { text: 'Batal', style: 'cancel' },
              { text: 'Buka Pengaturan', onPress: () => void Linking.openSettings() },
            ]
          : [{ text: 'OK' }],
      );
      return;
    }
    clearError();
    setScannerVisible(true);
  }

  async function handleScanned(data: string) {
    setScannerVisible(false);
    const parsed = parseQrPayload(data);
    if (!parsed) {
      setResult({ kind: 'failed', reason: 'QR yang dipindai bukan QR presensi SiPrak.' });
      return;
    }
    if (parsed.sessionId !== sessionId) {
      setResult({ kind: 'failed', reason: 'QR ini milik sesi praktikum lain.' });
      return;
    }
    if (isQrExpired(parsed.expiresAt)) {
      setResult({ kind: 'failed', reason: 'QR sudah kedaluwarsa. Minta asisten praktikum memperbarui QR, lalu pindai lagi.' });
      return;
    }

    setResult({ kind: 'processing' });
    let location: DeviceCoordinates | null = coords;
    if (!location || Date.now() - location.timestamp > LOCATION_MAX_AGE_MS) {
      location = await refreshLocation();
    }
    if (!location) {
      setResult({ kind: 'failed', reason: 'Lokasi tidak dapat diperoleh. Pastikan GPS aktif lalu coba lagi.' });
      return;
    }

    const submitted = await submitAttendance(location, parsed.token);
    setResult(submitted ? { kind: 'success' } : { kind: 'failed' });
  }

  return (
    <Shell>
      <SessionHeading session={session} />
      <SessionInfoPills session={session} />

      <View style={detailStyles.sectionGap} />
      <DetailHeading title="Presensi" />

      <PillStack>
        <InfoPill icon="infoBold" label="Status: " value={statusValue} valueColor={statusColor} />
        {recorded ? (
          <>
            <InfoPill
              icon="timeBold"
              text={`${markedAbsent ? 'Dikoreksi pada' : 'Presensi pada'}: ${formatAttendanceTimeWIB(attendanceTime) ?? '-'}`}
            />
            <InfoPill icon="profileBold" text={`${markedAbsent ? 'Dikoreksi oleh' : 'Presensi oleh'}: ${attendanceBy}`} />
          </>
        ) : approvedLeave ? (
          <>
            <InfoPill
              icon="timeBold"
              text={`Presensi pada: ${formatAttendanceTimeWIB(approvedLeave.reviewedAt ?? null) ?? '-'}`}
            />
            <InfoPill icon="profileBold" text="Presensi oleh: Asisten Praktikum" />
          </>
        ) : sessionLeave ? (
          <InfoPill
            icon="permit"
            label="Pengajuan izin: "
            value={leavePending ? 'Menunggu keputusan' : 'Ditolak'}
            valueColor={leavePending ? C.yellow : C.red}
          />
        ) : null}
      </PillStack>

      {canAttend ? (
        <LocationCheckCard
          state={locationState}
          onRetry={() => {
            if (labError || (!labLoading && !lab)) setRetryNonce((n) => n + 1);
            else void refreshLocation();
          }}
        />
      ) : session.status === 'dijadwalkan' && !approvedLeave ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>Presensi dapat dilakukan setelah asisten membuka sesi.</Text>
        </View>
      ) : null}

      <AttendanceActions
        showLeave={showLeaveButton}
        leaveLabel={leavePending ? 'Lihat Izin' : 'Ajukan Izin'}
        onLeave={() => {
          if (leavePending && sessionLeave) {
            router.push({ pathname: '/leave/[id]', params: { id: sessionLeave.id } });
            return;
          }
          clearLeaveSubmitError();
          setLeaveSheetVisible(true);
        }}
        showCamera={canAttend}
        cameraEnabled={cameraEnabled}
        onCamera={() => void handleOpenCamera()}
      />

      <QrScannerModal
        visible={scannerVisible}
        coords={coords}
        onClose={() => setScannerVisible(false)}
        onScanned={(data) => void handleScanned(data)}
      />

      <AttendanceResultModal
        result={result?.kind === 'failed' ? { kind: 'failed', reason: result.reason ?? submitError } : result}
        onContinue={() => setResult(null)}
        onDismiss={() => setResult(null)}
        onRetry={() => {
          // Gagal: langsung kembali ke kamera untuk scan ulang.
          setResult(null);
          clearError();
          setScannerVisible(true);
        }}
      />

      <LeaveRequestSheet
        visible={leaveSheetVisible}
        sessions={[session]}
        preselectedSession={session}
        attendanceBySessionId={attendance ? { [session.id]: attendance } : {}}
        leaveBySessionId={leaveBySessionId}
        submitting={leaveSubmitting}
        submittingStep={leaveSubmittingStep}
        error={leaveSubmitError}
        onClearError={clearLeaveSubmitError}
        onCancel={() => {
          if (!leaveSubmitting) {
            clearLeaveSubmitError();
            setLeaveSheetVisible(false);
          }
        }}
        onSubmit={async (targetSessionId, alasan) => {
          const outcome = await submitLeaveRequest({ sessionId: targetSessionId, alasan });
          if (outcome.ok) {
            setLeaveSheetVisible(false);
            showLeaveSubmitSuccessAlert(outcome);
          }
          return outcome;
        }}
      />
    </Shell>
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
  notice: {
    ...EMPTY_CARD,
    marginTop: 11,
    minHeight: 81,
  },
  noticeText: {
    ...EMPTY_TEXT,
  },
});
