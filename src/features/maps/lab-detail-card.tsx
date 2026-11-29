import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { EMPTY_CARD, EMPTY_TEXT } from '@/components/common/empty-card';
import { FigmaIcon } from '@/components/common/FigmaIcon';
import { BORDER_COLOR, CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { BookBoldIcon } from '@/features/praktikan/components/praktikan-home-icons';
import { formatMeetingTitle } from '@/features/praktikan/utils/format';
import type { LabActivityItem, LabActivitySessionStatus } from '@/services/lab-activities-service';

/**
 * Kartu detail laboratorium di Peta, sesuai frame Figma "PETA LABORATORIUM CARD DETAIL LAB":
 * nama lab + tombol tutup, kotak Latitude / Longitude / Radius Presensi, lalu Sesi
 * Berlangsung dan Sesi Mendatang (kartu sesi dengan badge, atau kartu kosong bergaris
 * putus-putus).
 */

const C = {
  ink: '#000000',
  accent: '#F47321',
  grey: '#C7C7CC',
  muted: '#8E8E93',
  white: '#FFFFFF',
  scheduled: '#E5E5EA',
};

export interface LabDetailCardLab {
  name: string;
  latitude: number;
  longitude: number;
  radius: number;
}

const BADGE: Record<LabActivitySessionStatus, { label: string; tone: 'live' | 'scheduled' | 'done' }> = {
  dibuka: { label: 'BERLANGSUNG', tone: 'live' },
  dijadwalkan: { label: 'TERJADWAL', tone: 'scheduled' },
  jadwal_rutin: { label: 'TERJADWAL', tone: 'scheduled' },
  ditutup: { label: 'SELESAI', tone: 'done' },
};

export default function LabDetailCard({
  lab,
  onClose,
  ongoingActivity,
  nextActivity,
  ongoingCount,
  upcomingCount,
  activitiesLoading,
  activitiesError,
  onRetryActivities,
}: {
  lab: LabDetailCardLab;
  onClose: () => void;
  ongoingActivity: LabActivityItem | null;
  nextActivity: LabActivityItem | null;
  ongoingCount: number;
  upcomingCount: number;
  activitiesLoading: boolean;
  activitiesError: string | null;
  onRetryActivities: () => void;
}) {
  const { height: windowHeight } = useWindowDimensions();
  const cardMaxHeight = Math.max(260, Math.min(460, Math.round(windowHeight * 0.56)));

  return (
    <View style={[styles.card, { maxHeight: cardMaxHeight }]}>
      {/* Header tetap di atas supaya tombol tutup tidak ikut tergulir. */}
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={2}>
          {lab.name}
        </Text>
        <Pressable
          accessibilityLabel="Tutup detail laboratorium"
          accessibilityRole="button"
          hitSlop={10}
          onPress={onClose}
          style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
        >
          <Svg width={10} height={10} viewBox="0 0 24 24" fill="none">
            <Path d="M5 5L19 19M19 5L5 19" stroke="#48484A" strokeWidth={3.2} strokeLinecap="round" />
          </Svg>
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
      >
        <View style={styles.metrics}>
          <Metric label="Latitude" value={lab.latitude.toFixed(6)} />
          <Metric label="Longitude" value={lab.longitude.toFixed(6)} />
          <Metric label="Radius Presensi" value={`${lab.radius} m`} />
        </View>

        {activitiesLoading ? (
          <View style={[styles.emptyBox, styles.stateRow]}>
            <ActivityIndicator size="small" color={C.muted} />
            <Text style={styles.emptyText}>Memuat sesi praktikum...</Text>
          </View>
        ) : activitiesError ? (
          <Pressable
            accessibilityRole="button"
            onPress={onRetryActivities}
            style={({ pressed }) => [styles.emptyBox, pressed && styles.pressed]}
          >
            <Text style={styles.emptyText}>Gagal memuat sesi praktikum: {activitiesError}</Text>
            <Text style={styles.retryText}>Ketuk untuk mencoba lagi</Text>
          </Pressable>
        ) : (
          <>
            <SessionSection
              title="Sesi Berlangsung"
              item={ongoingActivity}
              extraCount={Math.max(0, ongoingCount - 1)}
              emptyMessage="Tidak ada sesi yang sedang berlangsung saat ini."
            />
            <SessionSection
              title="Sesi Mendatang"
              item={nextActivity}
              extraCount={Math.max(0, upcomingCount - 1)}
              emptyMessage="Belum ada jadwal sesi berikutnya di lab ini."
            />
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.metricValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function SessionSection({
  title,
  item,
  extraCount,
  emptyMessage,
}: {
  title: string;
  item: LabActivityItem | null;
  extraCount: number;
  emptyMessage: string;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {extraCount > 0 ? <Text style={styles.extraCount}>+{extraCount} lainnya</Text> : null}
      </View>
      {item ? (
        <SessionCard item={item} />
      ) : (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>{emptyMessage}</Text>
        </View>
      )}
    </View>
  );
}

function SessionCard({ item }: { item: LabActivityItem }) {
  const badge = BADGE[item.status] ?? BADGE.dijadwalkan;
  return (
    <View style={styles.sessionCard}>
      <View style={styles.sessionHeader}>
        <Text style={styles.sessionTitle} numberOfLines={1}>
          {item.practicumName}
        </Text>
        <View style={[styles.badge, badgeStyle[badge.tone]]}>
          <Text style={[styles.badgeText, badgeTextStyle[badge.tone]]}>{badge.label}</Text>
        </View>
      </View>
      {item.moduleTitle ? (
        <View style={styles.sessionRow}>
          <BookBoldIcon size={12} color={C.ink} />
          <Text style={styles.sessionRowText} numberOfLines={1}>
            {formatMeetingTitle(item.moduleTitle)}
          </Text>
        </View>
      ) : null}
      <View style={styles.sessionRow}>
        <FigmaIcon name="calendarBold" size={12} color={C.ink} />
        <Text style={styles.sessionRowText} numberOfLines={1}>
          {item.scheduleTime}
        </Text>
      </View>
    </View>
  );
}

const badgeStyle = StyleSheet.create({
  live: { backgroundColor: C.accent },
  scheduled: { backgroundColor: C.scheduled, borderColor: C.grey, borderWidth: 1 },
  done: { borderColor: C.grey, borderWidth: 1 },
});

const badgeTextStyle = StyleSheet.create({
  live: { color: C.white },
  scheduled: { color: C.muted },
  done: { color: C.muted },
});

const styles = StyleSheet.create({
  // Kartu 350pt, radius 25.
  card: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 25,
    borderWidth: 1,
    boxShadow: '0px 4px 14px rgba(0, 0, 0, 0.10)',
    paddingBottom: 22,
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
  },
  title: {
    color: C.ink,
    flex: 1,
    fontFamily: FONT.bold,
    fontSize: 20,
    letterSpacing: -0.8,
    lineHeight: 25,
  },
  closeButton: {
    alignItems: 'center',
    borderColor: C.grey,
    borderRadius: 10,
    borderWidth: 1,
    height: 20,
    justifyContent: 'center',
    width: 20,
  },
  scroll: {
    flexShrink: 1,
  },
  scrollContent: {
    gap: 11,
    paddingTop: 10,
  },

  // Latitude / Longitude / Radius: 3 kotak 42pt, jarak 5.
  metrics: {
    flexDirection: 'row',
    gap: 5,
  },
  metric: {
    borderColor: BORDER_COLOR,
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    height: 42,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  metricLabel: {
    color: C.ink,
    fontFamily: FONT.medium,
    fontSize: 10,
    letterSpacing: -0.2,
    lineHeight: 12,
  },
  metricValue: {
    color: C.accent,
    fontFamily: FONT.medium,
    fontSize: 12.5,
    letterSpacing: -0.3,
    lineHeight: 15,
  },

  section: {
    gap: 7,
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    color: C.ink,
    fontFamily: FONT.semibold,
    fontSize: 13.5,
    letterSpacing: -0.4,
  },
  extraCount: {
    color: C.muted,
    fontFamily: FONT.medium,
    fontSize: 11,
  },

  emptyBox: {
    ...EMPTY_CARD,
    borderRadius: 8,
    minHeight: 30,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  emptyText: {
    ...EMPTY_TEXT,
    fontSize: 11.5,
    lineHeight: 15,
  },
  stateRow: {
    flexDirection: 'row',
    gap: 8,
  },
  retryText: {
    color: C.accent,
    fontFamily: FONT.semibold,
    fontSize: 11.5,
  },

  // Kartu sesi: radius 12, judul + badge, lalu baris pertemuan & jadwal.
  sessionCard: {
    borderColor: BORDER_COLOR,
    borderRadius: 12,
    borderWidth: 1,
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  sessionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginBottom: 1,
  },
  sessionTitle: {
    color: C.ink,
    flex: 1,
    fontFamily: FONT.bold,
    fontSize: 12.5,
    letterSpacing: -0.5,
  },
  badge: {
    alignItems: 'center',
    borderRadius: 8,
    height: 15,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  badgeText: {
    fontFamily: FONT.bold,
    fontSize: 7,
    letterSpacing: 0.1,
  },
  sessionRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  sessionRowText: {
    color: C.ink,
    flexShrink: 1,
    fontFamily: FONT.regular,
    fontSize: 11.5,
    letterSpacing: -0.2,
  },
  pressed: {
    opacity: 0.7,
  },
});
