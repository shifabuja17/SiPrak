import { formatClock, formatSessionDate } from '@/utils/session-time';

import type { Jadwal, Session } from './types';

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

/**
 * Mencari sesi lain milik Asprak yang jadwalnya bertumpang tindih.
 * Sesi yang sudah ditutup atau sudah melewati jam selesai tidak dihitung lagi.
 * Batas akhir bersifat eksklusif: sesi 09.00–11.00 tidak bentrok dengan 11.00–13.00.
 */
export function findOverlappingSession(
  candidate: Pick<Session, 'waktuMulai' | 'waktuSelesai'>,
  sessions: readonly Session[],
  excludedSessionId?: string,
  now = Date.now(),
): Session | null {
  const candidateStart = candidate.waktuMulai?.getTime();
  const candidateEnd = candidate.waktuSelesai?.getTime();

  if (candidateStart == null || candidateEnd == null || candidateEnd <= candidateStart) return null;

  return (
    sessions.find((session) => {
      if (session.id === excludedSessionId || session.status === 'ditutup') return false;

      const otherStart = session.waktuMulai?.getTime();
      const otherEnd = session.waktuSelesai?.getTime();
      if (otherStart == null || otherEnd == null || otherEnd <= otherStart || otherEnd <= now) return false;

      return candidateStart < otherEnd && otherStart < candidateEnd;
    }) ?? null
  );
}

/**
 * Tanggal jadwal reguler yang digantikan pada minggu yang sama dengan `referenceDate`.
 * `hari` memakai format SiPrak: 1 = Senin ... 7 = Minggu.
 */
export function occurrenceDateInSameWeek(referenceDate: Date, jadwal: Jadwal): Date {
  const result = new Date(referenceDate);
  result.setHours(0, 0, 0, 0);
  const mondayOffset = (result.getDay() + 6) % 7;
  result.setDate(result.getDate() - mondayOffset + jadwal.hari - 1);
  return result;
}
