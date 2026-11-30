import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FONT } from '@/constants/fonts';
import type { LeaveRequestDoc, PraktikanSession } from '@/features/praktikan/types';
import { formatAttendanceTimeWIB } from '@/features/praktikan/utils/format';

import { LEAVE_STATUS_CHIP } from './leave-history';
import {
  DETAIL_COLORS as C,
  DetailChip,
  DetailHeading,
  detailStyles,
  InfoPill,
  PillStack,
  SessionHeading,
  SessionInfoPills,
} from './session-detail-ui';

/**
 * Isi halaman Detail Pengajuan Izin sesuai frame Figma "DETAIL PENGAJUAN": info sesi
 * (pertemuan, tanggal, jam, lokasi) dan isi pengajuan (alasan, kategori AI, waktu
 * pengajuan, catatan Asprak). Tombol Ajukan Ulang hanya muncul untuk izin DITOLAK dan
 * nonaktif (abu-abu) bila sesi sudah selesai.
 */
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
  const note = leave.catatanAsisten?.trim();

  return (
    <>
      <SessionHeading session={session} />

      {session ? (
        <SessionInfoPills session={session} />
      ) : (
        <Text style={detailStyles.sessionMissing}>{sessionError ?? 'Memuat detail sesi...'}</Text>
      )}

      <View style={detailStyles.divider} />

      <DetailHeading title="Pengajuan Izin" chip={<DetailChip label={statusChip.label} color={statusChip.color} />} />

      <PillStack>
        <InfoPill icon="permitBold" text={`Alasan Izin: ${leave.alasan}`} multiline />
        <InfoPill icon="aiBold" text={`Kategori AI: ${leave.kategoriAI ?? 'Tidak tersedia'}`} />
        <InfoPill icon="timeBold" text={`Diajukan pada: ${formatAttendanceTimeWIB(leave.createdAt) ?? 'baru saja'}`} />
        {note ? <InfoPill icon="noteBold" text={`Catatan Asprak: ${note}`} multiline /> : null}
      </PillStack>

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

const styles = StyleSheet.create({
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
