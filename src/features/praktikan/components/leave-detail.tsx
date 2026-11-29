import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FigmaIcon, type FigmaIconName } from '@/components/common/FigmaIcon';
import { BORDER_COLOR, CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import type { FirestoreSessionStatus, LeaveRequestDoc, PraktikanSession } from '@/features/praktikan/types';
import { formatAttendanceTimeWIB, formatMeetingTitle } from '@/features/praktikan/utils/format';
import { formatClock, formatSessionDate } from '@/utils/session-time';

import { LEAVE_STATUS_CHIP } from './leave-history';
import { BookBoldIcon } from './praktikan-home-icons';

/**
 * Isi halaman Detail Pengajuan Izin sesuai frame Figma "DETAIL PENGAJUAN": info sesi
 * (pertemuan, tanggal, jam, lokasi) dan isi pengajuan (alasan, kategori AI, waktu
 * pengajuan, catatan Asprak). Tombol Ajukan Ulang hanya muncul untuk izin DITOLAK dan
 * nonaktif (abu-abu) bila sesi sudah selesai.
 */

const C = {
  ink: '#000000',
  accent: '#F47321',
  grey: '#C7C7CC',
  muted: '#8E8E93',
  white: '#FFFFFF',
  disabledBg: '#F2F2F7',
};

const SESSION_CHIP: Record<FirestoreSessionStatus, { label: string; filled: boolean }> = {
  dijadwalkan: { label: 'BELUM DIMULAI', filled: false },
  dibuka: { label: 'BERLANGSUNG', filled: true },
  ditutup: { label: 'SELESAI', filled: false },
};

function clock(date: Date): string {
  return formatClock(date).replace('.', ':');
}

export default function LeaveDetailView({
  leave,
  session,
  sessionError,
  canResubmit,
  onResubmit,
}: {
  leave: LeaveRequestDoc;
  session: PraktikanSession | null;
  sessionError?: string | null;
  canResubmit: boolean;
  onResubmit: () => void;
}) {
  const statusChip = LEAVE_STATUS_CHIP[leave.status];
  const sessionChip = session ? SESSION_CHIP[session.status] : null;
  const note = leave.catatanAsisten?.trim();

  return (
    <>
      <View style={styles.titleRow}>
        <Text style={styles.heading} numberOfLines={2}>
          {session?.practicumName ?? 'Sesi Praktikum'}
        </Text>
        {sessionChip ? (
          <View style={[styles.chip, sessionChip.filled ? styles.chipFilled : styles.chipOutline]}>
            <Text style={[styles.chipText, !sessionChip.filled && styles.chipTextMuted]}>{sessionChip.label}</Text>
          </View>
        ) : null}
      </View>

      {session ? (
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
      ) : (
        <Text style={styles.sessionMissing}>{sessionError ?? 'Memuat detail sesi...'}</Text>
      )}

      <View style={styles.divider} />

      <View style={styles.titleRow}>
        <Text style={styles.heading}>Pengajuan Izin</Text>
        <View style={[styles.chip, { backgroundColor: statusChip.color }]}>
          <Text style={styles.chipText}>{statusChip.label}</Text>
        </View>
      </View>

      <View style={styles.pills}>
        <InfoPill icon="permit" text={`Alasan Izin: ${leave.alasan}`} multiline />
        <InfoPill icon="aiBold" text={`Kategori AI: ${leave.kategoriAI ?? 'Tidak tersedia'}`} />
        <InfoPill
          icon="timeBold"
          text={`Diajukan pada: ${formatAttendanceTimeWIB(leave.createdAt) ?? 'baru saja'}`}
        />
        {note ? <InfoPill icon="noteBold" text={`Catatan Asprak: ${note}`} multiline /> : null}
      </View>

      {leave.status === 'ditolak' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !canResubmit }}
          disabled={!canResubmit}
          onPress={onResubmit}
          style={({ pressed }) => [
            styles.button,
            canResubmit ? styles.buttonActive : styles.buttonDisabled,
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.buttonText, !canResubmit && styles.buttonTextDisabled]}>Ajukan Ulang</Text>
        </Pressable>
      ) : null}
    </>
  );
}

function InfoPill({
  icon,
  text,
  multiline = false,
}: {
  icon: FigmaIconName | ReactNode;
  text: string;
  multiline?: boolean;
}) {
  return (
    <View style={[styles.pill, multiline && styles.pillMultiline]}>
      <View style={multiline ? styles.pillIconTop : undefined}>
        {typeof icon === 'string' ? <FigmaIcon name={icon as FigmaIconName} size={14} color={C.ink} /> : icon}
      </View>
      <Text style={styles.pillText} numberOfLines={multiline ? undefined : 1}>
        {text}
      </Text>
    </View>
  );
}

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
  chipFilled: {
    backgroundColor: C.accent,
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
    gap: 5,
    marginTop: 6,
  },
  pill: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    maxWidth: '100%',
    minHeight: 20,
    paddingLeft: 10,
    paddingRight: 11,
  },
  pillMultiline: {
    alignItems: 'flex-start',
    borderRadius: 13,
    maxWidth: '85%',
    paddingVertical: 6,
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
  button: {
    alignItems: 'center',
    borderRadius: 14,
    height: 40,
    justifyContent: 'center',
    marginTop: 31,
  },
  buttonActive: {
    backgroundColor: C.accent,
  },
  buttonDisabled: {
    backgroundColor: C.disabledBg,
    borderColor: C.grey,
    borderWidth: 1,
  },
  buttonText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 16,
    letterSpacing: -0.5,
  },
  buttonTextDisabled: {
    color: C.muted,
  },
  pressed: {
    opacity: 0.75,
  },
});
