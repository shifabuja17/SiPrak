import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FigmaIcon, type FigmaIconName } from '@/components/common/FigmaIcon';
import { BORDER_COLOR, CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import type { FirestoreSessionStatus, PraktikanSession } from '@/features/praktikan/types';
import { formatMeetingTitle } from '@/features/praktikan/utils/format';
import { formatClock, formatSessionDate } from '@/utils/session-time';

import { BookBoldIcon } from './praktikan-home-icons';

/**
 * Bagian bersama halaman detail Praktikan (Sesi & Presensi, Detail Pengajuan): judul besar
 * dengan badge status sesi, kapsul info sesi (pertemuan, tanggal, jam, lokasi), dan kapsul
 * keterangan dengan ikon.
 */

export const DETAIL_COLORS = {
  ink: '#000000',
  accent: '#F47321',
  grey: '#C7C7CC',
  muted: '#8E8E93',
  white: '#FFFFFF',
  green: '#34C759',
  yellow: '#FFCC00',
  red: '#FF383C',
  disabledBg: '#F2F2F7',
};

const C = DETAIL_COLORS;

const SESSION_CHIP: Record<FirestoreSessionStatus, { label: string; filled: boolean }> = {
  dijadwalkan: { label: 'BELUM DIMULAI', filled: false },
  dibuka: { label: 'BERLANGSUNG', filled: true },
  ditutup: { label: 'SELESAI', filled: false },
};

function clock(date: Date): string {
  return formatClock(date).replace('.', ':');
}

/** Badge kecil di kanan judul. `color` untuk badge berwarna penuh (mis. status izin). */
export function DetailChip({
  label,
  color,
  outline = false,
}: {
  label: string;
  color?: string;
  outline?: boolean;
}) {
  return (
    <View
      style={[
        styles.chip,
        outline ? styles.chipOutline : { backgroundColor: color ?? C.accent },
      ]}
    >
      <Text style={[styles.chipText, outline && styles.chipTextMuted]}>{label}</Text>
    </View>
  );
}

/** Judul besar (28pt) dengan badge opsional di kanan. */
export function DetailHeading({ title, chip, lines = 2 }: { title: string; chip?: ReactNode; lines?: number }) {
  return (
    <View style={styles.titleRow}>
      <Text style={styles.heading} numberOfLines={lines} accessibilityRole="header">
        {title}
      </Text>
      {chip}
    </View>
  );
}

/** Judul nama sesi dengan badge BERLANGSUNG / SELESAI / BELUM DIMULAI. */
export function SessionHeading({ session, fallbackTitle = 'Sesi Praktikum' }: { session: PraktikanSession | null; fallbackTitle?: string }) {
  const chip = session ? SESSION_CHIP[session.status] : null;
  return (
    <DetailHeading
      title={session?.practicumName ?? fallbackTitle}
      chip={chip ? <DetailChip label={chip.label} outline={!chip.filled} /> : null}
    />
  );
}

/** Kapsul pertemuan, tanggal, jam, dan lokasi sesi. */
export function SessionInfoPills({ session }: { session: PraktikanSession }) {
  return (
    <View style={styles.pills}>
      <InfoPill icon={<BookBoldIcon size={14} color={C.ink} />} text={formatMeetingTitle(session.moduleTitle)} />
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
    </View>
  );
}

/** Tumpukan kapsul (jarak 6) di bawah judul. */
export function PillStack({ children }: { children: ReactNode }) {
  return <View style={styles.pills}>{children}</View>;
}

/**
 * Kapsul keterangan dengan ikon. Isi berupa `text`, atau `label` + `value` (nilai bisa
 * diberi warna, mis. "Status: Sudah Presensi" dengan nilai hijau).
 */
export function InfoPill({
  icon,
  text,
  label,
  value,
  valueColor,
  multiline = false,
}: {
  icon: FigmaIconName | ReactNode;
  text?: string;
  label?: string;
  value?: string;
  valueColor?: string;
  multiline?: boolean;
}) {
  return (
    <View style={[styles.pill, multiline && styles.pillMultiline]}>
      <View style={multiline ? styles.pillIconTop : undefined}>
        {typeof icon === 'string' ? <FigmaIcon name={icon as FigmaIconName} size={14} color={C.ink} /> : icon}
      </View>
      <Text style={styles.pillText} numberOfLines={multiline ? undefined : 1}>
        {text ?? (
          <>
            {label}
            <Text style={valueColor ? { color: valueColor } : undefined}>{value}</Text>
          </>
        )}
      </Text>
    </View>
  );
}

export const detailStyles = StyleSheet.create({
  sessionMissing: {
    color: C.muted,
    fontFamily: FONT.medium,
    fontSize: 13,
    marginTop: 6,
  },
  divider: {
    backgroundColor: C.grey,
    height: 1,
    marginBottom: 10,
    marginTop: 20,
  },
  /** Jarak antar-bagian tanpa garis (Sesi & Presensi). */
  sectionGap: {
    height: 34,
  },
});

const styles = StyleSheet.create({
  titleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
  },
  heading: {
    color: C.ink,
    flexShrink: 1,
    fontFamily: FONT.bold,
    fontSize: 28,
    letterSpacing: -1.4,
    lineHeight: 34,
  },
  chip: {
    alignItems: 'center',
    borderRadius: 10,
    height: 20,
    justifyContent: 'center',
    paddingHorizontal: 11,
  },
  chipOutline: {
    backgroundColor: 'transparent',
    borderColor: C.grey,
    borderWidth: 1,
  },
  chipText: {
    color: C.white,
    fontFamily: FONT.bold,
    fontSize: 9,
    letterSpacing: 0.2,
  },
  chipTextMuted: {
    color: C.muted,
  },
  pills: {
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 8,
  },
  pill: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 7,
    maxWidth: '100%',
    minHeight: 27,
    paddingLeft: 11,
    paddingRight: 13,
  },
  pillMultiline: {
    alignItems: 'flex-start',
    borderRadius: 15,
    maxWidth: '85%',
    paddingVertical: 8,
  },
  pillIconTop: {
    marginTop: 1,
  },
  pillText: {
    color: C.ink,
    flexShrink: 1,
    fontFamily: FONT.medium,
    fontSize: 12.5,
    letterSpacing: -0.3,
    lineHeight: 15,
  },
});
