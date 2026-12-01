import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';

import { subscribeClassRoster } from '@/features/academic/services/roster-service';
import { db } from '@/lib/firebase';

/** Status yang bisa diatur Asprak secara manual (mis. praktikan tidak bisa memindai QR). */
export type CorrectableAttendanceStatus = 'hadir' | 'izin' | 'tidak_hadir';

function readStatus(value: unknown): CorrectableAttendanceStatus {
  return value === 'tidak_hadir' || value === 'izin' ? value : 'hadir';
}

export interface SessionAttendanceRecap {
  uid: string;
  nama: string;
  nim: string | null;
  hadir: boolean;
  statusPresensi: CorrectableAttendanceStatus | null;
  waktu: string | null;
  isLate: boolean;
  /** Status terakhir diatur Asprak (bukan presensi QR praktikan). */
  correctedByAsprak: boolean;
}

interface ClassMemberData {
  uid: string;
  nama: string;
  nim: string | null;
}

interface AttendanceData {
  uid: string;
  nama: string;
  waktu: unknown;
  status: unknown;
  isLate: unknown;
  correctedBy: unknown;
}

interface TimestampLike {
  toDate: () => Date;
}

const WAIVABLE_FINE_STATUSES = [
  'belum_dibayar',
  'unpaid',
  'failed',
  'gagal',
  'expired',
  'kedaluwarsa',
];

function isTimestamp(value: unknown): value is TimestampLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof value.toDate === 'function'
  );
}

function formatAttendanceTime(value: unknown): string | null {
  if (!value) return null;

  if (typeof value === 'string') return value;

  let date: Date | null = null;

  if (isTimestamp(value)) {
    date = value.toDate();
  } else if (value instanceof Date) {
    date = value;
  }

  if (!date || Number.isNaN(date.getTime())) return null;

  return (
    date.toLocaleTimeString('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).replace(/\./g, ':') + ' WIB'
  );
}

// ==========================================
// REAL-TIME REKAP PRESENSI
// ==========================================

// Menggabungkan peserta kelas dengan data presensi.
export function subscribeSessionAttendance(
  sessionId: string,
  classId: string,
  onData: (records: SessionAttendanceRecap[]) => void,
  onError: (error: Error) => void,
) {
  let members: ClassMemberData[] | null = null;
  let attendances: AttendanceData[] | null = null;

  function emitRecap() {
    if (members === null || attendances === null) return;

    const attendanceMap = new Map(
      attendances.map((item) => [item.uid, item]),
    );

    const recap: SessionAttendanceRecap[] = members.map((member) => {
      const attendance = attendanceMap.get(member.uid);

      const statusPresensi: CorrectableAttendanceStatus | null = attendance ? readStatus(attendance.status) : null;

      return {
        uid: member.uid,
        nama: member.nama,
        nim: member.nim,
        hadir: statusPresensi === 'hadir',
        statusPresensi,
        waktu: attendance
          ? formatAttendanceTime(attendance.waktu)
          : null,

        // FR-17: membaca penanda keterlambatan.
        isLate: attendance?.isLate === true,
        correctedByAsprak: Boolean(attendance?.correctedBy),
      };
    });

    onData(recap);
  }

  const unsubscribeMembers = subscribeClassRoster(
    classId,
    (roster) => {
      members = roster.map((item) => ({ uid: item.uid, nama: item.nama, nim: item.nim }));
      emitRecap();
    },
    onError,
  );

  const unsubscribeAttendances = onSnapshot(
    collection(db, 'sessions', sessionId, 'attendance'),
    (snapshot) => {
      attendances = snapshot.docs.map((item) => {
        const data = item.data();

        return {
          uid: String(data.uid ?? item.id),
          nama: String(data.nama ?? 'Tanpa Nama'),
          waktu: data.waktu,
          status: data.status,
          correctedBy: data.correctedBy,

          // Mengambil isLate dari Firestore.
          isLate: data.isLate,
        };
      });

      emitRecap();
    },
    onError,
  );

  return () => {
    unsubscribeMembers();
    unsubscribeAttendances();
  };
}

// ==========================================
// KOREKSI PRESENSI DAN AUDIT TRAIL
// ==========================================

/**
 * Mengatur status kehadiran secara manual dan membuat audit trail.
 *
 * Jika status diatur menjadi tidak_hadir atau izin:
 * - Denda belum_dibayar dapat dibebaskan.
 * - Denda failed/gagal/expired/kedaluwarsa dapat dibebaskan.
 * - Denda pending tidak diubah.
 * - Denda success/paid/lunas tidak diubah.
 *
 * Pembebasan denda dan koreksi presensi dilakukan
 * dalam satu transaksi Firestore.
 */
export async function correctSessionAttendance({
  sessionId,
  uid,
  nama,
  targetStatus,
  correctedBy,
  reason,
}: {
  sessionId: string;
  uid: string;
  nama: string;
  targetStatus: CorrectableAttendanceStatus;
  correctedBy: string;
  reason: string;
}): Promise<void> {
  const normalizedSessionId = sessionId.trim();
  const normalizedUid = uid.trim();
  const normalizedNama = nama.trim();
  const normalizedCorrectedBy = correctedBy.trim();
  const normalizedReason = reason.trim();

  if (
    !normalizedSessionId ||
    !normalizedUid ||
    !normalizedNama ||
    !normalizedCorrectedBy
  ) {
    throw new Error('Data presensi tidak lengkap.');
  }

  if (normalizedReason.length < 5 || normalizedReason.length > 300) {
    throw new Error('Alasan koreksi harus berisi 5–300 karakter.');
  }

  const attendanceRef = doc(
    db,
    'sessions',
    normalizedSessionId,
    'attendance',
    normalizedUid,
  );

  const fineRef = doc(
    db,
    'fines',
    `${normalizedSessionId}_${normalizedUid}`,
  );

  const auditRef = doc(
    collection(
      db,
      'sessions',
      normalizedSessionId,
      'attendance',
      normalizedUid,
      'auditLogs',
    ),
  );

  await runTransaction(db, async (transaction) => {
    // --------------------------------------
    // MEMBACA DATA SEBELUM WRITE
    // --------------------------------------

    const attendanceSnapshot = await transaction.get(attendanceRef);

    // Denda hanya perlu dibaca ketika status baru bukan hadir.
    const fineSnapshot =
      targetStatus !== 'hadir'
        ? await transaction.get(fineRef)
        : null;

    let previousStatus: CorrectableAttendanceStatus;

    // --------------------------------------
    // KOREKSI DOKUMEN PRESENSI
    // --------------------------------------

    if (attendanceSnapshot.exists()) {
      const currentData = attendanceSnapshot.data();

      previousStatus = readStatus(currentData.status);

      if (previousStatus === targetStatus) {
        throw new Error('Status presensi sudah sesuai.');
      }

      transaction.update(attendanceRef, {
        status: targetStatus,
        correctedAt: serverTimestamp(),
        correctedBy: normalizedCorrectedBy,
        correctionReason: normalizedReason,
        lastAuditId: auditRef.id,
      });
    } else {
      // Dokumen belum ada berarti sebelumnya Tidak Hadir.
      previousStatus = 'tidak_hadir';

      if (targetStatus === 'tidak_hadir') {
        throw new Error('Status presensi sudah sesuai.');
      }

      // Tidak membuat koordinat, jarak, atau waktu presensi palsu.
      transaction.set(attendanceRef, {
        uid: normalizedUid,
        nama: normalizedNama,
        status: targetStatus,
        correctedAt: serverTimestamp(),
        correctedBy: normalizedCorrectedBy,
        correctionReason: normalizedReason,
        lastAuditId: auditRef.id,
      });
    }

    // --------------------------------------
    // PEMBEBASAN DENDA
    // --------------------------------------

    if (
      targetStatus !== 'hadir' &&
      fineSnapshot?.exists()
    ) {
      const fine = fineSnapshot.data();

      // Pastikan denda memang milik sesi dan Praktikan ini.
      if (
        fine.userId !== normalizedUid ||
        fine.sessionId !== normalizedSessionId ||
        fine.attendanceId !== normalizedUid
      ) {
        throw new Error(
          'Data denda tidak konsisten dengan presensi. Pembebasan dibatalkan.',
        );
      }

      const currentFineStatus =
        typeof fine.status === 'string'
          ? fine.status.trim().toLowerCase()
          : '';

      if (WAIVABLE_FINE_STATUSES.includes(currentFineStatus)) {
        transaction.update(fineRef, {
          status: 'dibebaskan',
          waiverReason:
            targetStatus === 'izin' ? 'presensi_dikoreksi_izin' : 'presensi_dikoreksi_tidak_hadir',
          waivedBy: normalizedCorrectedBy,
          waivedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Status pending dan status lunas sengaja tidak diubah.
    }
    transaction.set(auditRef, {
      previousStatus,
      newStatus: targetStatus,
      reason: normalizedReason,
      changedBy: normalizedCorrectedBy,
      changedAt: serverTimestamp(),
    });
  });
}
