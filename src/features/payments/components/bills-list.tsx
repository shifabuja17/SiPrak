import { Image } from 'expo-image';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { useTabBarOverlap } from '@/components/app-tabs';
import ConfirmModal from '@/components/common/ConfirmModal';
import { FigmaIcon } from '@/components/common/FigmaIcon';
import { EMPTY_CARD, EMPTY_TEXT } from '@/components/common/empty-card';
import { courseKeyFromCode } from '@/features/academic/mappers';
import { wibDayKey } from '@/components/common/session-schedule';
import { BORDER_COLOR, CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { Pager, dayLabel } from '@/features/praktikan/components/attendance-history';
import DatePickerSheet from '@/features/praktikan/components/date-picker-sheet';
import FilterDropdown, { FilterChip, type FilterOption } from '@/features/praktikan/components/filter-dropdown';
import { BookIcon, FunnelIcon } from '@/features/praktikan/components/praktikan-home-icons';
import { useFitCount } from '@/features/praktikan/hooks/use-fit-count';
import { formatMeetingTitle } from '@/features/praktikan/utils/format';
import type { PraktikanSession } from '@/features/praktikan/types';

import { isFinePayable, type Fine, type FineStatus } from '../types';

/**
 * Tab "Tagihan" di halaman Presensi & Tagihan (Figma "PRESENSI & TAGIHAN - TAGIHAN"):
 * kartu ringkasan "Tagihan Sudah Dibayar", filter kelas / tanggal / urutan, kartu tagihan
 * berhalaman. Kartu yang masih bisa dibayar membuka konfirmasi pembayaran Midtrans.
 */

const TIME_ZONE = 'Asia/Jakarta';
const ALL = 'all';
const CARD_HEIGHT_ESTIMATE = 76;
const CARD_GAP = 6;
const NAVBAR_GAP = 40;
const H_PADDING = 26;

const C = {
  ink: '#000000',
  accent: '#F47321',
  sky: '#65D0F4',
  green: '#34C759',
  yellow: '#FFCC00',
  red: '#FF383C',
  grey: '#C7C7CC',
  muted: '#8E8E93',
  white: '#FFFFFF',
};

const FLOWERS_IMAGE = require('../../../../assets/icons/figma/FLOWERS.png');

const CHIP: Record<FineStatus, { label: string; bg: string; fg: string; outline?: boolean }> = {
  unpaid: { label: 'BELUM DIBAYAR', bg: C.accent, fg: C.white },
  pending: { label: 'MENUNGGU', bg: C.yellow, fg: C.white },
  paid: { label: 'LUNAS', bg: C.green, fg: C.white },
  failed: { label: 'GAGAL', bg: C.red, fg: C.white },
  expired: { label: 'KEDALUWARSA', bg: C.red, fg: C.white },
  waived: { label: 'DIBEBASKAN', bg: CARD_BG, fg: C.muted, outline: true },
};

const PAY_TITLE: Partial<Record<FineStatus, string>> = {
  unpaid: 'Bayar Tagihan?',
  pending: 'Lanjutkan Pembayaran?',
  failed: 'Bayar Ulang Tagihan?',
  expired: 'Bayar Ulang Tagihan?',
};

const SORT_OPTIONS: FilterOption[] = [
  { value: 'newest', label: 'Terbaru' },
  { value: 'oldest', label: 'Terlama' },
];

function rupiah(amount: number): string {
  return `Rp${Math.round(amount).toLocaleString('id-ID')}`;
}

function clock(date: Date): string {
  return date
    .toLocaleTimeString('id-ID', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false })
    .replace('.', ':');
}

/** "Selasa, 24 November · 13:00 - 15:00 WIB" */
function sessionDateLine(session: PraktikanSession | undefined, fallback: Date | null): string {
  const start = session?.waktuMulai ?? fallback;
  if (!start) return '-';
  const day = start.toLocaleDateString('id-ID', { timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long' });
  if (!session?.waktuMulai) return day;
  const end = session.waktuSelesai;
  return `${day} · ${end ? `${clock(start)} - ${clock(end)} WIB` : `${clock(start)} WIB`}`;
}

interface BillEntry {
  fine: Fine;
  session: PraktikanSession | undefined;
  classKey: string;
  dayKey: string | null;
  sortTime: number;
}

export default function BillsList({
  fines,
  sessionsById,
  tabs,
  placeholder,
  banners,
  payingFineId,
  onPay,
}: {
  fines: readonly Fine[];
  sessionsById: Readonly<Record<string, PraktikanSession>>;
  /** Tab Kehadiran / Tagihan di bawah header. */
  tabs: ReactNode;
  /** Pengganti daftar saat memuat / galat. */
  placeholder?: ReactNode;
  banners?: ReactNode;
  payingFineId: string | null;
  /** renew = Bayar Ulang (order baru, transaksi lama ditinggalkan). */
  onPay: (fine: Fine, renew: boolean) => void;
}) {
  const tabBarOverlap = useTabBarOverlap();
  const [classFilter, setClassFilter] = useState(ALL);
  const [dayFilter, setDayFilter] = useState(ALL);
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(0);
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [confirmFine, setConfirmFine] = useState<Fine | null>(null);
  const [confirmRenew, setConfirmRenew] = useState(false);

  const entries = useMemo<BillEntry[]>(
    () =>
      fines.map((fine) => {
        const session = fine.sessionId ? sessionsById[fine.sessionId] : undefined;
        const start = session?.waktuMulai ?? fine.createdAt;
        return {
          fine,
          session,
          classKey: courseKeyFromCode(session?.classCode) ?? '-',
          dayKey: start ? wibDayKey(start) : null,
          sortTime: start?.getTime() ?? 0,
        };
      }),
    [fines, sessionsById],
  );

  // Ringkasan: terbayar dari total tagihan (yang dibebaskan tidak dihitung).
  const totals = useMemo(() => {
    let paid = 0;
    let total = 0;
    for (const fine of fines) {
      if (fine.status === 'waived') continue;
      total += fine.amount;
      if (fine.status === 'paid') paid += fine.amount;
    }
    return { paid, total };
  }, [fines]);

  const classOptions = useMemo<FilterOption[]>(() => {
    const keys = [...new Set(entries.map((entry) => entry.classKey))].sort((a, b) => a.localeCompare(b, 'id'));
    return [{ value: ALL, label: 'Semua Kelas' }, ...keys.map((key) => ({ value: key, label: key }))];
  }, [entries]);

  const markedDays = useMemo(() => {
    const days = new Set<string>();
    for (const entry of entries) {
      if (entry.dayKey && (classFilter === ALL || entry.classKey === classFilter)) days.add(entry.dayKey);
    }
    return days;
  }, [entries, classFilter]);

  const filtered = useMemo(() => {
    const direction = sort === 'oldest' ? 1 : -1;
    return entries
      .filter(
        (entry) =>
          (classFilter === ALL || entry.classKey === classFilter) && (dayFilter === ALL || entry.dayKey === dayFilter),
      )
      .sort((a, b) => (a.sortTime - b.sortTime) * direction);
  }, [entries, classFilter, dayFilter, sort]);

  const { count: pageSize, onAreaLayout, itemLayout } = useFitCount(CARD_HEIGHT_ESTIMATE, CARD_GAP, {
    fallback: 4,
    min: 3,
    resetKey: `${classFilter}|${dayFilter}|${sort}|${entries.length}`,
  });
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  const applyFilter = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(0);
  };
  const isFiltered = classFilter !== ALL || dayFilter !== ALL;
  const confirmEntry = confirmFine ? entries.find((entry) => entry.fine.id === confirmFine.id) : undefined;

  return (
    <>
      {tabs}

      <View style={styles.summary}>
        <Image source={FLOWERS_IMAGE} style={styles.summaryFlower} contentFit="contain" />
        <Text style={styles.summaryLabel}>Tagihan Sudah Dibayar</Text>
        <Text style={styles.summaryAmount} numberOfLines={1} adjustsFontSizeToFit>
          {rupiah(totals.paid)}
          <Text style={styles.summaryTotal}>/{Math.round(totals.total).toLocaleString('id-ID')}</Text>
        </Text>
      </View>

      <View style={styles.filters}>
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
        <FilterDropdown
          accessibilityLabel="Urutkan"
          icon={<FunnelIcon size={14} color={C.accent} />}
          label={sort === 'oldest' ? 'Terlama' : 'Terbaru'}
          options={SORT_OPTIONS}
          value={sort}
          onChange={applyFilter(setSort)}
        />
      </View>

      {banners ? <View style={styles.banners}>{banners}</View> : null}

      <View style={[styles.body, { paddingBottom: tabBarOverlap + NAVBAR_GAP }]}>
        {placeholder ? (
          placeholder
        ) : visible.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              {isFiltered ? 'Tidak ada tagihan yang cocok dengan filter' : 'Kamu tidak punya tagihan denda'}
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.list} onLayout={onAreaLayout}>
              {visible.map((entry) => (
                <BillCard
                  key={entry.fine.id}
                  entry={entry}
                  paying={payingFineId === entry.fine.id}
                  onLayout={itemLayout(entry.fine.id)}
                  onPress={
                    isFinePayable(entry.fine.status)
                      ? () => {
                          setConfirmRenew(false);
                          setConfirmFine(entry.fine);
                        }
                      : undefined
                  }
                  onRenew={
                    entry.fine.status === 'pending'
                      ? () => {
                          setConfirmRenew(true);
                          setConfirmFine(entry.fine);
                        }
                      : undefined
                  }
                />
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

      <ConfirmModal
        visible={confirmFine !== null}
        title={confirmFine ? (confirmRenew ? 'Bayar Ulang Tagihan?' : PAY_TITLE[confirmFine.status] ?? 'Bayar Tagihan?') : ''}
        message={
          confirmFine
            ? `${rupiah(confirmFine.amount)} untuk ${billLine(confirmEntry)}.`
            : ''
        }
        confirmText="Bayar"
        cancelText="Batal"
        onConfirm={() => {
          const fine = confirmFine;
          setConfirmFine(null);
          if (fine) onPay(fine, confirmRenew);
        }}
        onCancel={() => setConfirmFine(null)}
      />
    </>
  );
}

/** "PPK-D1 · Pertemuan 5: React Native" */
function billLine(entry: BillEntry | undefined): string {
  if (!entry?.session) return 'sesi praktikum';
  const meeting = formatMeetingTitle(entry.session.moduleTitle);
  return entry.session.classCode ? `${entry.session.classCode} · ${meeting}` : meeting;
}

function BillCard({
  entry,
  paying,
  onLayout,
  onPress,
  onRenew,
}: {
  entry: BillEntry;
  paying: boolean;
  onLayout?: (event: LayoutChangeEvent) => void;
  /** Ada bila tagihan masih bisa dibayar. */
  onPress?: () => void;
  /** Ada bila tagihan masih menunggu: buat transaksi baru. */
  onRenew?: () => void;
}) {
  const { fine, session } = entry;
  const chip = CHIP[fine.status];
  return (
    <Pressable
      onLayout={onLayout}
      disabled={!onPress || paying}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${rupiah(fine.amount)}, ${billLine(entry)}, ${chip.label.toLowerCase()}${onPress ? ', ketuk untuk membayar' : ''}`}
      style={({ pressed }) => [styles.card, (pressed || paying) && styles.pressed]}
    >
      <Text style={styles.amount} numberOfLines={1}>
        {rupiah(fine.amount)}
      </Text>
      <View style={[styles.cardInfo, onRenew && styles.cardInfoRenew]}>
        <View style={styles.metaItem}>
          <BookIcon size={13} color={C.accent} />
          <Text style={styles.metaText} numberOfLines={1}>
            {billLine(entry)}
          </Text>
        </View>
        <View style={styles.metaItem}>
          <FigmaIcon name="calendarBold" size={13} color={C.accent} />
          <Text style={styles.metaText} numberOfLines={1}>
            {sessionDateLine(session, fine.createdAt)}
          </Text>
        </View>
      </View>
      <View
        style={[
          styles.chip,
          { backgroundColor: chip.bg },
          chip.outline && styles.chipOutline,
        ]}
      >
        <Text style={[styles.chipText, { color: chip.fg }]}>{paying ? 'MEMPROSES' : chip.label}</Text>
      </View>
      {onRenew ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Bayar ulang tagihan"
          disabled={paying}
          hitSlop={6}
          onPress={onRenew}
          style={({ pressed }) => [styles.renew, (pressed || paying) && styles.pressed]}
        >
          <FigmaIcon name="retry" size={12} color={C.white} />
          <Text style={styles.renewText}>Bayar Ulang</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  summary: {
    backgroundColor: C.sky,
    borderRadius: 26,
    height: 96,
    justifyContent: 'center',
    marginHorizontal: H_PADDING,
    marginTop: 12,
    overflow: 'hidden',
    paddingHorizontal: 20,
  },
  summaryFlower: {
    height: 260,
    position: 'absolute',
    right: -80,
    top: -60,
    width: 260,
  },
  summaryLabel: {
    color: C.white,
    fontFamily: FONT.bold,
    fontSize: 16,
    letterSpacing: -0.4,
  },
  summaryAmount: {
    color: C.white,
    fontFamily: FONT.extrabold,
    fontSize: 34,
    letterSpacing: -1.2,
    lineHeight: 40,
    maxWidth: '78%',
  },
  summaryTotal: {
    fontSize: 20,
    letterSpacing: -0.6,
  },
  filters: {
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'flex-end',
    marginTop: 12,
    paddingHorizontal: H_PADDING,
  },
  banners: {
    gap: 8,
    marginTop: 12,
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
  card: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 18,
    borderWidth: 1,
    gap: 6,
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  amount: {
    color: C.accent,
    fontFamily: FONT.extrabold,
    fontSize: 22,
    letterSpacing: -0.8,
    paddingRight: 90,
  },
  cardInfo: {
    gap: 4,
  },
  cardInfoRenew: {
    paddingRight: 104,
  },
  metaItem: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  metaText: {
    color: C.accent,
    flexShrink: 1,
    fontFamily: FONT.medium,
    fontSize: 10.5,
    letterSpacing: -0.15,
    lineHeight: 14,
  },
  chip: {
    alignItems: 'center',
    borderRadius: 9,
    height: 18,
    justifyContent: 'center',
    paddingHorizontal: 9,
    position: 'absolute',
    right: 12,
    top: 10,
  },
  renew: {
    alignItems: 'center',
    backgroundColor: C.accent,
    borderRadius: 13,
    bottom: 12,
    flexDirection: 'row',
    gap: 4,
    height: 26,
    paddingHorizontal: 10,
    position: 'absolute',
    right: 12,
  },
  renewText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 11,
    letterSpacing: -0.2,
  },
  chipOutline: {
    borderColor: C.grey,
    borderWidth: 1,
  },
  chipText: {
    fontFamily: FONT.bold,
    fontSize: 7.5,
    letterSpacing: 0.2,
  },
  emptyCard: {
    ...EMPTY_CARD,
    height: 96,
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
