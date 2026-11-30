import { formatClock, formatSessionDate } from '@/utils/session-time';

/**
 * Aturan waktu sesi (dicerminkan di firestore.rules):
 * - Sesi hanya bisa dibuka antara `waktuMulai` dan `waktuSelesai`.
 * - Sesi yang masih dibuka setelah `waktuSelesai` ditutup otomatis, dan presensi
 *   Praktikan ditolak setelah `waktuSelesai`.
 */

/** Nilai `closedBy` untuk sesi yang ditutup otomatis karena waktunya habis. */
export const AUTO_CLOSED_BY = 'otomatis';

export interface SessionTimes {
  waktuMulai?: Date | null;
  waktuSelesai?: Date | null;
}

function clock(date: Date): string {
  return formatClock(date).replace('.', ':');
}

/** Alasan sesi belum/tidak bisa dibuka sekarang; null bila boleh dibuka. */
export function sessionOpenBlockReason(times: SessionTimes, now = new Date()): string | null {
  const { waktuMulai, waktuSelesai } = times;
  if (!waktuMulai) return 'Sesi belum punya jadwal. Atur tanggal dan jam sesi terlebih dahulu.';
  if (now.getTime() < waktuMulai.getTime()) {
    return `Sesi baru bisa dibuka mulai ${formatSessionDate(waktuMulai)} pukul ${clock(waktuMulai)} WIB.`;
  }
  if (waktuSelesai && now.getTime() >= waktuSelesai.getTime()) {
    return 'Waktu sesi sudah lewat. Ubah jadwal sesi terlebih dahulu bila ingin membukanya.';
  }
  return null;
}

/** Sesi dibuka yang waktu selesainya sudah lewat (perlu ditutup otomatis). */
export function isSessionOverdue(
  session: SessionTimes & { status: string },
  now = Date.now(),
): boolean {
  return session.status === 'dibuka' && !!session.waktuSelesai && now >= session.waktuSelesai.getTime();
}
