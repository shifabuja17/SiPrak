import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StatusBar, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FigmaIcon } from '@/components/common/FigmaIcon';
import { EMPTY_CARD, EMPTY_TEXT } from '@/components/common/empty-card';
import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { useAuth } from '@/context/AuthContext';
import { Pager } from '@/features/praktikan/components/attendance-history';
import FilterDropdown, { type FilterOption } from '@/features/praktikan/components/filter-dropdown';
import HistoryHeader from '@/features/praktikan/components/history-header';
import { FunnelIcon } from '@/features/praktikan/components/praktikan-home-icons';
import { useFitCount } from '@/features/praktikan/hooks/use-fit-count';

import {
  markNotificationsRead,
  subscribeMyNotifications,
  type InboxNotification,
} from '../services/notification-inbox';
import { openNotificationDestination } from '../utils/notification-destination';

/**
 * Riwayat Notifikasi (Figma "NOTIFIKASI"): header lingkaran dengan tombol kembali,
 * filter urutan, dan kartu notifikasi berhalaman (head + body + waktu masuk).
 * Notifikasi yang belum dibaca diberi titik oranye; semuanya ditandai dibaca saat dibuka.
 */

const TIME_ZONE = 'Asia/Jakarta';
const H_PADDING = 26;
const CARD_HEIGHT_ESTIMATE = 96;
const CARD_GAP = 6;
const BOTTOM_GAP = 24;

const C = {
  ink: '#000000',
  accent: '#F47321',
  sky: '#65D0F4',
  green: '#34C759',
  yellow: '#FFCC00',
  red: '#FF383C',
  muted: '#8E8E93',
  white: '#FFFFFF',
};

const SORT_OPTIONS: FilterOption[] = [
  { value: 'newest', label: 'Terbaru' },
  { value: 'oldest', label: 'Terlama' },
];

/** Label & warna chip per jenis notifikasi. */
function chipFor(type: string): { label: string; color: string } {
  switch (type) {
    case 'session_opened':
      return { label: 'SESI DIBUKA', color: C.accent };
    case 'schedule_changed':
      return { label: 'JADWAL', color: C.sky };
    case 'leave_accepted':
      return { label: 'IZIN DITERIMA', color: C.green };
    case 'leave_rejected':
      return { label: 'IZIN DITOLAK', color: C.red };
    case 'attendance_updated':
      return { label: 'KEHADIRAN', color: C.accent };
    case 'class_joined':
      return { label: 'KELAS', color: C.sky };
    case 'payment_success':
      return { label: 'PEMBAYARAN LUNAS', color: C.green };
    case 'payment_pending':
      return { label: 'MENUNGGU BAYAR', color: C.yellow };
    case 'payment_failed':
      return { label: 'PEMBAYARAN GAGAL', color: C.red };
    case 'payment_expired':
      return { label: 'KEDALUWARSA', color: C.red };
    case 'fine_created':
      return { label: 'TAGIHAN BARU', color: C.yellow };
    case 'leave_submitted':
      return { label: 'IZIN BARU', color: C.yellow };
    default:
      return type.startsWith('fine_') || type.startsWith('payment_')
        ? { label: 'TAGIHAN', color: C.yellow }
        : { label: 'INFO', color: C.muted };
  }
}

/** "Selasa, 24 November · 13:07 WIB" */
function receivedLine(date: Date | null): string {
  if (!date) return 'Baru saja';
  const day = date.toLocaleDateString('id-ID', { timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long' });
  const time = date
    .toLocaleTimeString('id-ID', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false })
    .replace('.', ':');
  return `${day} · ${time} WIB`;
}

export default function NotificationHistory() {
  const { user, role } = useAuth();
  const insets = useSafeAreaInsets();
  const uid = user?.uid ?? null;
  const [items, setItems] = useState<InboxNotification[] | null>(null);
  const [error, setError] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(0);
  const marked = useRef(new Set<string>());

  useEffect(() => {
    if (!uid) return;
    return subscribeMyNotifications(uid, setItems, (err) => setError(err.message));
  }, [uid]);

  // Semua notifikasi yang belum dibaca ditandai dibaca begitu halaman dibuka
  // (titik oranye tetap tampil selama halaman ini terbuka).
  const [unreadAtOpen, setUnreadAtOpen] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!items) return;
    const unread = items.filter((item) => !item.read && !marked.current.has(item.id)).map((item) => item.id);
    setUnreadAtOpen((previous) => {
      const next = new Set(previous ?? []);
      unread.forEach((id) => next.add(id));
      return next;
    });
    if (unread.length === 0) return;
    unread.forEach((id) => marked.current.add(id));
    markNotificationsRead(unread).catch((err: Error) => console.warn('Gagal menandai notifikasi dibaca:', err.message));
  }, [items]);

  const sorted = useMemo(() => {
    const list = [...(items ?? [])];
    return sort === 'oldest' ? list.reverse() : list;
  }, [items, sort]);

  const { count: pageSize, onAreaLayout, itemLayout } = useFitCount(CARD_HEIGHT_ESTIMATE, CARD_GAP, {
    fallback: 5,
    min: 3,
    resetKey: `${sort}|${sorted.length}`,
  });
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = sorted.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  // Halaman tujuan ditentukan per jenis notifikasi (lihat notification-destination).
  const canOpen = Boolean(role);

  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <HistoryHeader
        title="Notifikasi"
        art="threeCircles"
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />

      <View style={styles.filters}>
        <FilterDropdown
          accessibilityLabel="Urutkan"
          icon={<FunnelIcon size={14} color={C.accent} />}
          label={sort === 'oldest' ? 'Terlama' : 'Terbaru'}
          options={SORT_OPTIONS}
          value={sort}
          onChange={(value) => {
            setSort(value);
            setPage(0);
          }}
        />
      </View>

      <View style={[styles.body, { paddingBottom: insets.bottom + BOTTOM_GAP }]}>
        {visible.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              {error ? `Riwayat notifikasi gagal dimuat. ${error}` : items === null ? 'Memuat notifikasi...' : 'Riwayat notifikasi akan muncul disini'}
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.list} onLayout={onAreaLayout}>
              {visible.map((item) => (
                <NotificationCard
                  key={item.id}
                  item={item}
                  unread={unreadAtOpen?.has(item.id) ?? !item.read}
                  onLayout={itemLayout(item.id)}
                  onPress={canOpen ? () => openNotificationDestination({ ...item.data, type: item.type }) : undefined}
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
    </View>
  );
}

function NotificationCard({
  item,
  unread,
  onLayout,
  onPress,
}: {
  item: InboxNotification;
  unread: boolean;
  onLayout?: (event: LayoutChangeEvent) => void;
  onPress?: () => void;
}) {
  const chip = chipFor(item.type);
  return (
    <Pressable
      onLayout={onLayout}
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${unread ? 'Belum dibaca, ' : ''}${item.title}. ${item.body}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.cardHeader}>
        {unread ? <View style={styles.unreadDot} /> : null}
        <Text style={styles.cardTitle} numberOfLines={1}>
          {item.title}
        </Text>
        <View style={[styles.chip, { backgroundColor: chip.color }]}>
          <Text style={styles.chipText}>{chip.label}</Text>
        </View>
      </View>
      <Text style={styles.cardBody} numberOfLines={3}>
        {item.body}
      </Text>
      <View style={styles.metaItem}>
        <FigmaIcon name="timeBold" size={13} color={C.accent} />
        <Text style={styles.metaText} numberOfLines={1}>
          {receivedLine(item.createdAt)}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: {
    backgroundColor: PAGE_BG,
    flex: 1,
  },
  filters: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 14,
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
    gap: 4,
    paddingBottom: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  cardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  unreadDot: {
    backgroundColor: C.accent,
    borderRadius: 4,
    height: 8,
    width: 8,
  },
  cardTitle: {
    color: C.ink,
    flex: 1,
    fontFamily: FONT.bold,
    fontSize: 14,
    letterSpacing: -0.3,
    lineHeight: 18,
  },
  cardBody: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 12.5,
    letterSpacing: -0.2,
    lineHeight: 17,
  },
  metaItem: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    marginTop: 3,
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
    paddingHorizontal: 10,
  },
  chipText: {
    color: C.white,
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
