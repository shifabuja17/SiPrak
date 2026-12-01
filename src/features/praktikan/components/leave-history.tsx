import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, StatusBar, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { useTabBarOverlap } from '@/components/app-tabs';
import { EMPTY_CARD, EMPTY_TEXT } from '@/components/common/empty-card';
import { FigmaIcon, type FigmaIconName } from '@/components/common/FigmaIcon';
import { courseKeyFromCode } from '@/features/academic/mappers';
import { wibDayKey } from '@/components/common/session-schedule';
import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { useFitCount } from '@/features/praktikan/hooks/use-fit-count';
import type {
  FirestoreSessionStatus,
  LeaveRequestDoc,
  LeaveRequestStatus,
  PraktikanSession,
} from '@/features/praktikan/types';
import { formatMeetingTitle } from '@/features/praktikan/utils/format';

import { classInitials, dayLabel, Pager, sessionDateLine } from './attendance-history';
import DatePickerSheet from './date-picker-sheet';
import FilterDropdown, { FilterChip, type FilterOption } from './filter-dropdown';
import HistoryHeader from './history-header';
import { BookIcon } from './praktikan-home-icons';

/**
 * Daftar Pengajuan Izin Praktikan sesuai frame Figma "PENGAJUAN IZIN": header kotak
 * (RECTANGLES), filter status pengajuan / kelas / tanggal, kartu pengajuan dengan tombol
 * Detail, dan tombol halaman. Halaman tidak digulir; jumlah kartu menyesuaikan ruang.
 */

const ALL = 'all';
const CARD_HEIGHT_ESTIMATE = 117;
const CARD_GAP = 6;
/** Jarak tombol halaman ke navbar melayang (sama dengan Riwayat Kehadiran). */
const NAVBAR_GAP = 40;
const H_PADDING = 26;

const C = {
  ink: '#000000',
  accent: '#F47321',
  green: '#34C759',
  yellow: '#FFCC00',
  red: '#FF383C',
  white: '#FFFFFF',
};

export const LEAVE_STATUS_CHIP: Record<LeaveRequestStatus, { label: string; color: string }> = {
  menunggu: { label: 'MENUNGGU', color: C.yellow },
  diterima: { label: 'DITERIMA', color: C.green },
  ditolak: { label: 'DITOLAK', color: C.red },
};

export const SESSION_STATUS_LABEL: Record<FirestoreSessionStatus, string> = {
  dijadwalkan: 'Belum Dimulai',
  dibuka: 'Berlangsung',
  ditutup: 'Selesai',
};

const STATUS_OPTIONS: FilterOption[] = [
  { value: ALL, label: 'Semua Status' },
  { value: 'menunggu', label: 'Menunggu' },
  { value: 'diterima', label: 'Diterima' },
  { value: 'ditolak', label: 'Ditolak' },
];

export interface LeaveEntry {
  leave: LeaveRequestDoc;
  /** Sesi pengajuan; null bila sesi belum termuat / sudah tidak bisa dibaca. */
  session: PraktikanSession | null;
  classKey: string | null;
  dayKey: string | null;
  sortTime: number;
}

export function buildLeaveEntries(
  leaveRequests: readonly LeaveRequestDoc[],
  sessions: readonly PraktikanSession[],
): LeaveEntry[] {
  const sessionById = new Map(sessions.map((session) => [session.id, session]));
  return leaveRequests.map((leave) => {
    const session = sessionById.get(leave.sessionId) ?? null;
    return {
      leave,
      session,
      classKey: session ? (courseKeyFromCode(session.classCode) ?? classInitials(session.practicumName)) : null,
      dayKey: session?.waktuMulai ? wibDayKey(session.waktuMulai) : null,
      // Pengajuan yang baru dikirim (createdAt masih null) tampil paling atas.
      sortTime: leave.createdAt?.getTime() ?? Number.MAX_SAFE_INTEGER,
    };
  });
}

export default function LeaveHistory({
  entries,
  banners,
  placeholder,
}: {
  entries: readonly LeaveEntry[];
  banners?: ReactNode;
  placeholder?: ReactNode;
}) {
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [classFilter, setClassFilter] = useState(ALL);
  const [dayFilter, setDayFilter] = useState(ALL);
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [page, setPage] = useState(0);
  const tabBarOverlap = useTabBarOverlap();

  const { count: pageSize, onAreaLayout, itemLayout } = useFitCount(CARD_HEIGHT_ESTIMATE, CARD_GAP, {
    fallback: 4,
    min: 3,
    resetKey: `${statusFilter}|${classFilter}|${dayFilter}|${entries.length}`,
  });

  const classOptions = useMemo<FilterOption[]>(() => {
    const keys = [...new Set(entries.map((entry) => entry.classKey).filter((key): key is string => !!key))].sort(
      (a, b) => a.localeCompare(b, 'id'),
    );
    return [{ value: ALL, label: 'Semua Kelas' }, ...keys.map((key) => ({ value: key, label: key }))];
  }, [entries]);

  const markedDays = useMemo(() => {
    const days = new Set<string>();
    for (const entry of entries) {
      if (entry.dayKey && (classFilter === ALL || entry.classKey === classFilter)) days.add(entry.dayKey);
    }
    return days;
  }, [entries, classFilter]);

  const filtered = useMemo(
    () =>
      entries
        .filter(
          (entry) =>
            (statusFilter === ALL || entry.leave.status === statusFilter) &&
            (classFilter === ALL || entry.classKey === classFilter) &&
            (dayFilter === ALL || entry.dayKey === dayFilter),
        )
        .sort((a, b) => b.sortTime - a.sortTime),
    [entries, statusFilter, classFilter, dayFilter],
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  const applyFilter = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(0);
  };

  const isFiltered = statusFilter !== ALL || classFilter !== ALL || dayFilter !== ALL;
  const statusLabel =
    statusFilter === ALL ? 'Status' : (STATUS_OPTIONS.find((option) => option.value === statusFilter)?.label ?? 'Status');

  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <HistoryHeader title="Pengajuan Izin" art="rectangles" />

      <View style={styles.filters}>
        <FilterDropdown
          accessibilityLabel="Filter status pengajuan"
          icon={<FigmaIcon name="info" size={14} color={C.accent} />}
          label={statusFilter === ALL ? 'Status' : statusLabel}
          options={STATUS_OPTIONS}
          value={statusFilter}
          onChange={applyFilter(setStatusFilter)}
        />
        <FilterDropdown
          accessibilityLabel="Filter kelas"
          icon={<BookIcon size={14} color={C.accent} />}
          label={classFilter === ALL ? 'Kelas' : classFilter}
          options={classOptions}
          value={classFilter}
          onChange={applyFilter(setClassFilter)}
        />
        <FilterChip
          accessibilityLabel="Filter tanggal"
          icon={<FigmaIcon name="calendar" size={14} color={C.accent} />}
          label={dayFilter === ALL ? 'Tanggal' : dayLabel(dayFilter)}
          active={datePickerVisible}
          onPress={() => setDatePickerVisible(true)}
        />
      </View>

      {banners ? <View style={styles.banners}>{banners}</View> : null}

      <View style={[styles.body, { paddingBottom: tabBarOverlap + NAVBAR_GAP }]}>
        {placeholder ? (
          placeholder
        ) : visible.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              {isFiltered
                ? 'Tidak ada pengajuan izin yang cocok dengan filter'
                : 'Pengajuan izin kamu akan muncul disini'}
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.list} onLayout={onAreaLayout}>
              {visible.map((entry) => (
                <LeaveCard key={entry.leave.id} entry={entry} onLayout={itemLayout(entry.leave.id)} />
              ))}
            </View>
            {/* Tombol halaman hanya muncul bila isi tidak muat satu halaman. */}
            {pageCount > 1 ? (
              <View style={styles.pagerSlot}>
                <Pager page={currentPage} pageCount={pageCount} onChange={setPage} />
              </View>
            ) : null}
          </>
        )}
      </View>

      <DatePickerSheet
        visible={datePickerVisible}
        value={dayFilter === ALL ? null : dayFilter}
        todayKey={wibDayKey(new Date())}
        markedDays={markedDays}
        onClose={() => setDatePickerVisible(false)}
        onSelect={(dayKey) => {
          applyFilter(setDayFilter)(dayKey ?? ALL);
          setDatePickerVisible(false);
        }}
      />
    </View>
  );
}

function LeaveCard({ entry, onLayout }: { entry: LeaveEntry; onLayout?: (event: LayoutChangeEvent) => void }) {
  const { leave, session } = entry;
  const chip = LEAVE_STATUS_CHIP[leave.status];
  const title = session?.practicumName ?? 'Sesi Praktikum';

  return (
    <View style={styles.card} onLayout={onLayout}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {title}
        </Text>
        <View style={[styles.chip, { backgroundColor: chip.color }]}>
          <Text style={styles.chipText}>{chip.label}</Text>
        </View>
      </View>
      <Text style={styles.cardModule} numberOfLines={1}>
        {session ? formatMeetingTitle(session.moduleTitle) : 'Detail sesi belum termuat'}
      </Text>

      <View style={styles.metaList}>
        {session ? (
          <>
            <MetaItem icon="calendarBold" text={sessionDateLine(session)} />
            <MetaItem icon="locationBold" text={session.classRoom} />
            <View style={styles.metaRowBesideButton}>
              <MetaItem icon="infoBold" text={`Status Sesi: ${SESSION_STATUS_LABEL[session.status]}`} />
            </View>
          </>
        ) : null}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Detail pengajuan izin ${title}`}
        onPress={() => router.push({ pathname: '/leave/[id]', params: { id: leave.id } })}
        style={({ pressed }) => [styles.detailButton, pressed && styles.pressed]}
      >
        <Text style={styles.detailText}>Detail</Text>
      </Pressable>
    </View>
  );
}

function MetaItem({ icon, text }: { icon: FigmaIconName; text: string }) {
  return (
    <View style={styles.metaItem}>
      <FigmaIcon name={icon} size={13} color={C.accent} />
      <Text style={styles.metaText} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    backgroundColor: PAGE_BG,
    flex: 1,
  },
  // Gaya chip sama dengan Riwayat Kehadiran; ruang kiri dilonggarkan karena ada 3 chip lebar.
  filters: {
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'flex-end',
    marginTop: 14,
    paddingLeft: 16,
    paddingRight: H_PADDING,
  },
  banners: {
    gap: 8,
    marginTop: 15,
    paddingHorizontal: H_PADDING,
  },
  body: {
    flex: 1,
    marginTop: 12,
    paddingHorizontal: H_PADDING,
  },
  list: {
    flex: 1,
    gap: CARD_GAP,
    overflow: 'hidden',
  },

  // Kartu sama dengan Riwayat Kehadiran (lebar 350, radius 18); tombol Detail di pojok kanan bawah.
  card: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 18,
    borderWidth: 1,
    paddingBottom: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  cardHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 8,
  },
  cardTitle: {
    color: C.ink,
    flex: 1,
    fontFamily: FONT.bold,
    fontSize: 14,
    letterSpacing: -0.3,
    lineHeight: 18,
  },
  cardModule: {
    color: C.accent,
    fontFamily: FONT.semibold,
    fontSize: 13,
    letterSpacing: -0.2,
    lineHeight: 16,
    marginTop: 2,
  },
  metaList: {
    gap: 3,
    marginTop: 7,
  },
  metaRowBesideButton: {
    marginRight: 84,
  },
  metaItem: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: 5,
  },
  metaText: {
    color: C.accent,
    flexShrink: 1,
    fontFamily: FONT.medium,
    fontSize: 11,
    letterSpacing: -0.15,
    lineHeight: 14,
  },
  chip: {
    alignItems: 'center',
    borderRadius: 9,
    height: 18,
    justifyContent: 'center',
    marginRight: -3,
    marginTop: -1,
    paddingHorizontal: 10,
  },
  chipText: {
    color: C.white,
    fontFamily: FONT.bold,
    fontSize: 7.5,
    letterSpacing: 0.2,
  },
  detailButton: {
    alignItems: 'center',
    backgroundColor: C.accent,
    borderRadius: 13,
    bottom: 10,
    height: 26,
    justifyContent: 'center',
    position: 'absolute',
    right: 10,
    width: 76,
  },
  detailText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 13.5,
    letterSpacing: -0.3,
  },

  emptyCard: {
    ...EMPTY_CARD,
    height: 81,
  },
  emptyText: {
    ...EMPTY_TEXT,
  },
  pagerSlot: {
    height: 42,
    marginTop: 8,
  },
  pressed: {
    opacity: 0.7,
  },
});
