import { router, useLocalSearchParams } from 'expo-router';

import { notifyAttendanceUpdated } from '@/features/notifications/services/notification-triggers';
import { useMemo, useState } from 'react';
import { Alert, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FigmaIcon } from '@/components/common/FigmaIcon';
import { PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { PillTabsBar } from '@/features/aslab-dashboard/components/dashboard-ui';
import SessionQrPanel from '@/features/attendance-qr/session-qr-panel';
import {
  ASPRAK_COLORS as C,
  ASPRAK_H_PADDING,
  EmptyNote,
  PagedList,
  PersonCard,
} from '@/features/assistant/components/asprak-ui';
import SessionLeavePanel from '@/features/assistant/components/session-leave-panel';
import {
  attendanceStatus,
  NO_EXCUSED,
  useExcusedBySession,
  useSessionAttendance,
  type AttendanceStatus,
} from '@/features/assistant/hooks/use-session-attendance';
import {
  correctSessionAttendance,
  type CorrectableAttendanceStatus,
  type SessionAttendanceRecap,
} from '@/features/assistant/services/attendance-service';
import MemberSearchBar, { useMemberSearch } from '@/features/assistant/components/member-search-bar';
import { useAssistantSessions } from '@/features/assistant/state/assistant-sessions-context';
import type { PracticumSession } from '@/features/assistant/types';
import FilterDropdown, { type FilterOption } from '@/features/praktikan/components/filter-dropdown';
import { BookBoldIcon } from '@/features/praktikan/components/praktikan-home-icons';
import HistoryHeader from '@/features/praktikan/components/history-header';
import { DetailChip, DetailHeading, InfoPill, PillStack } from '@/features/praktikan/components/session-detail-ui';
import { auth } from '@/lib/firebase';
import { formatClock, formatSessionDate } from '@/utils/session-time';

type Section = 'qr' | 'kehadiran' | 'izin';

const SECTIONS: { key: Section; label: string }[] = [
  { key: 'qr', label: 'QR Presensi' },
  { key: 'kehadiran', label: 'Kehadiran' },
  { key: 'izin', label: 'Pengajuan Izin' },
];

const SESSION_CHIP: Record<PracticumSession['status'], { label: string; filled: boolean }> = {
  dibuka: { label: 'BERLANGSUNG', filled: true },
  dijadwalkan: { label: 'BELUM DIBUKA', filled: false },
  ditutup: { label: 'SELESAI', filled: false },
};

/** Label & warna (garis tepi + teks) dropdown status kehadiran. */
const STATUS_STYLE: Record<AttendanceStatus, { label: string; color: string }> = {
  hadir: { label: 'Hadir', color: C.green },
  izin: { label: 'Izin', color: '#E0A800' },
  tidak_hadir: { label: 'Tidak Hadir', color: C.red },
};

const STATUS_OPTIONS: FilterOption[] = (['hadir', 'izin', 'tidak_hadir'] as const).map((value) => ({
  value,
  label: STATUS_STYLE[value].label,
}));

/** Alasan yang dicatat di riwayat audit saat Asprak mengatur status manual. */
const DEFAULT_REASON: Record<CorrectableAttendanceStatus, string> = {
  hadir: 'Praktikan hadir, tetapi tidak dapat memindai QR presensi.',
  izin: 'Izin dicatat manual oleh Asisten Praktikum.',
  tidak_hadir: 'Praktikan tidak hadir pada sesi ini.',
};


const BOTTOM_GAP = 24;

function clock(date: Date): string {
  return formatClock(date).replace('.', ':');
}

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/assistant/sesi');
}

// ==========================================
// HALAMAN DETAIL SESI
// ==========================================

/**
 * Detail Sesi Asprak (Figma "DETAIL SESI"): info sesi, lalu tab QR Presensi / Kehadiran /
 * Pengajuan Izin. Sesi yang sedang berlangsung langsung membuka QR.
 */
export default function AssistantSessionDetailScreen() {
  const { sessionId, tab } = useLocalSearchParams<{ sessionId: string; tab?: string }>();
  const insets = useSafeAreaInsets();
  const { sessions, loading } = useAssistantSessions();
  const session = sessions.find((item) => item.id === sessionId) ?? null;
  // `tab` dari notifikasi (mis. pengajuan izin baru membuka tab Pengajuan Izin).
  const [section, setSection] = useState<Section | null>(
    tab === 'qr' || tab === 'kehadiran' || tab === 'izin' ? tab : null,
  );
  const activeSection: Section = section ?? (session?.status === 'dibuka' ? 'qr' : 'kehadiran');

  const { records, loading: recordsLoading, error: recordsError } = useSessionAttendance(sessionId, session?.classId);
  const nimByUid = useMemo(() => new Map(records.map((record) => [record.uid, record.nim])), [records]);

  const chip = session ? SESSION_CHIP[session.status] : null;

  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <HistoryHeader title="Detail Sesi" art="rectangles" onBack={goBack} />

      <View style={[styles.body, { paddingBottom: insets.bottom + BOTTOM_GAP }]}>
        {!session ? (
          <View style={styles.padded}>
            <EmptyNote text={loading ? 'Memuat sesi...' : 'Sesi tidak ditemukan atau bukan sesi kelas yang kamu ampu.'} />
          </View>
        ) : (
          <>
            <View style={styles.padded}>
              <DetailHeading
                title={session.practicumName}
                chip={chip ? <DetailChip label={chip.label} outline={!chip.filled} /> : null}
              />
              <SessionPills session={session} />
              <View style={styles.tabs}>
                <PillTabsBar<Section> options={SECTIONS} value={activeSection} onChange={setSection} />
              </View>
            </View>

            {activeSection === 'qr' ? (
              <SessionQrPanel key={session.status} sessionId={session.id} status={session.status} />
            ) : (
              <View style={[styles.padded, styles.panel]}>
                {activeSection === 'kehadiran' ? (
                  <AttendancePanel
                    session={session}
                    records={records}
                    loading={recordsLoading}
                    error={recordsError}
                  />
                ) : (
                  <SessionLeavePanel sessionId={session.id} nimByUid={nimByUid} />
                )}
              </View>
            )}
          </>
        )}
      </View>
    </View>
  );
}

/** Kapsul pertemuan, tanggal, jam, dan ruangan. */
function SessionPills({ session }: { session: PracticumSession }) {
  return (
    <PillStack>
      <InfoPill icon={<BookBoldIcon size={14} color={C.ink} />} text={session.moduleTitle} />
      {session.waktuMulai ? (
        <>
          <InfoPill icon="calendarBold" text={formatSessionDate(session.waktuMulai)} />
          <InfoPill
            icon="timeBold"
            text={
              session.waktuSelesai
                ? `${clock(session.waktuMulai)} - ${clock(session.waktuSelesai)} WIB`
                : `${clock(session.waktuMulai)} WIB`
            }
          />
        </>
      ) : (
        <InfoPill icon="timeBold" text={session.scheduleTime} />
      )}
      <InfoPill icon="locationBold" text={session.classRoom} />
    </PillStack>
  );
}

// ==========================================
// TAB KEHADIRAN
// ==========================================

function AttendancePanel({
  session,
  records,
  loading,
  error,
}: {
  session: PracticumSession;
  records: SessionAttendanceRecap[];
  loading: boolean;
  error: string;
}) {
  const excusedBySession = useExcusedBySession([session.id]);
  const excused = excusedBySession.get(session.id) ?? NO_EXCUSED;

  // UID praktikan yang statusnya sedang disimpan.
  const [savingUid, setSavingUid] = useState<string | null>(null);

  const rows = useMemo(
    () => records.map((record) => ({ record, status: attendanceStatus(record, excused) })),
    [records, excused],
  );
  // Cari nama / NIM dan urutkan nama A-Z atau Z-A.
  const search = useMemberSearch(rows, (row) => row.record.nama, (row) => row.record.nim);
  // Yang hadir selalu di atas; di dalam tiap kelompok tetap mengikuti urutan nama A-Z / Z-A.
  const recapRows = useMemo(
    () => [...search.filtered].sort((a, b) => Number(b.status === 'hadir') - Number(a.status === 'hadir')),
    [search.filtered],
  );

  /** Status yang dipilih dari dropdown langsung disimpan (tercatat oleh Asisten Praktikum). */
  async function changeStatus(record: SessionAttendanceRecap, current: AttendanceStatus, next: AttendanceStatus) {
    if (next === current || savingUid) return;
    const currentUid = auth.currentUser?.uid;
    if (!currentUid) {
      Alert.alert('Sesi login berakhir', 'Silakan login kembali sebelum mengubah status kehadiran.');
      return;
    }
    setSavingUid(record.uid);
    try {
      await correctSessionAttendance({
        sessionId: session.id,
        uid: record.uid,
        nama: record.nama,
        targetStatus: next,
        correctedBy: currentUid,
        // Alasan bawaan untuk riwayat audit (wajib menurut rules).
        reason: DEFAULT_REASON[next],
      });
      void notifyAttendanceUpdated({ uid: record.uid, sessionId: session.id, status: next });
    } catch (correctionError) {
      Alert.alert(
        'Gagal Mengubah Status',
        correctionError instanceof Error ? correctionError.message : 'Terjadi kesalahan saat mengubah status kehadiran.',
      );
    } finally {
      setSavingUid(null);
    }
  }

  if (session.status === 'dijadwalkan') {
    return <EmptyNote text="Kehadiran praktikan tercatat setelah sesi dibuka" />;
  }
  if (loading) return <EmptyNote text="Memuat kehadiran..." />;
  if (error) return <EmptyNote text={error} />;

  return (
    <View style={styles.flexFill}>
      <View style={styles.searchBar}>
        <MemberSearchBar query={search.query} onQuery={search.setQuery} sort={search.sort} onSort={search.setSort} />
      </View>
      <PagedList
        items={recapRows}
        keyOf={(row) => row.record.uid}
        estimatedHeight={56}
        min={2}
        resetKey={search.resetKey}
        empty={search.query ? 'Tidak ada praktikan yang cocok' : 'Belum ada praktikan yang terdaftar di kelas ini'}
        renderItem={({ record, status }, onLayout) => {
          const style = STATUS_STYLE[status];
          const statusLabel = status === 'hadir' && record.isLate ? 'Hadir (Telat)' : style.label;
          // Izin dari pengajuan yang sudah diterima hanya berubah lewat keputusan izin.
          const lockedByLeave = excused.has(record.uid);
          return (
            <PersonCard
              name={record.nama}
              nim={record.nim}
              onLayout={onLayout}
              detail={
                // Jam presensi di bawah NIM.
                status === 'hadir' && record.waktu ? (
                  <View style={styles.timeRow}>
                    {record.isLate ? <FigmaIcon name="lateBold" size={11} color={C.red} /> : null}
                    <Text style={[styles.timeText, record.isLate && styles.lateText]}>
                      {record.waktu.includes('WIB') ? record.waktu : `${record.waktu} WIB`}
                    </Text>
                  </View>
                ) : null
              }
              right={
                <FilterDropdown
                  accessibilityLabel={
                    lockedByLeave
                      ? `Status kehadiran ${record.nama} (izin dari pengajuan yang diterima)`
                      : `Status kehadiran ${record.nama}`
                  }
                  label={statusLabel}
                  options={STATUS_OPTIONS}
                  value={status}
                  tint={style.color}
                  minWidth={112}
                  menuMinWidth={150}
                  disabled={lockedByLeave || savingUid !== null}
                  trailingIcon={lockedByLeave ? null : <FigmaIcon name="dropdown" size={14} color={style.color} />}
                  onChange={(next) => void changeStatus(record, status, next as AttendanceStatus)}
                />
              }
            />
          );
        }}
      />
    </View>
  );
}

// ==========================================
// STYLE
// ==========================================

const styles = StyleSheet.create({
  flexFill: {
    flex: 1,
  },
  searchBar: {
    marginBottom: 10,
  },
  page: {
    backgroundColor: PAGE_BG,
    flex: 1,
  },
  body: {
    flex: 1,
    paddingTop: 26,
  },
  padded: {
    paddingHorizontal: ASPRAK_H_PADDING,
  },
  panel: {
    flex: 1,
    marginTop: 12,
  },
  tabs: {
    marginTop: 22,
  },
  timeRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 3,
  },
  timeText: {
    color: C.accent,
    fontFamily: FONT.regular,
    fontSize: 10.5,
    letterSpacing: -0.2,
  },
  lateText: {
    color: C.red,
  },
});
