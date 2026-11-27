import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';

import { db } from '@/lib/firebase';

export type CorrectableAttendanceStatus = 'hadir' | 'tidak_hadir';

export interface SessionAttendanceRecap {
  uid: string;
  nama: string;
  nim: string | null;
  hadir: boolean;
  statusPresensi: CorrectableAttendanceStatus | null;
  waktu: string | null;
  isLate: boolean;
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
}

interface TimestampLike {
  toDate: () => Date;
}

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
    }) + ' WIB'
  );
}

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

      const statusPresensi: CorrectableAttendanceStatus | null =
        attendance
          ? attendance.status === 'tidak_hadir'
            ? 'tidak_hadir'
            : 'hadir'
          : null;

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
      };
    });

    onData(recap);
  }

  const unsubscribeMembers = onSnapshot(
    collection(db, 'classes', classId, 'members'),
    (snapshot) => {
      members = snapshot.docs.map((item) => {
        const data = item.data();

        return {
          uid: String(data.uid ?? item.id),
          nama: String(data.nama ?? 'Tanpa Nama'),
          nim: data.nim ? String(data.nim) : null,
        };
      });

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

// Mengoreksi presensi dan membuat audit trail.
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
    const attendanceSnapshot = await transaction.get(attendanceRef);

    let previousStatus: CorrectableAttendanceStatus;

    if (attendanceSnapshot.exists()) {
      // Dokumen presensi sudah ada.
      const currentData = attendanceSnapshot.data();

      previousStatus =
        currentData.status === 'tidak_hadir'
          ? 'tidak_hadir'
          : 'hadir';

      if (previousStatus === targetStatus) {
        throw new Error('Status presensi sudah sesuai.');
      }

      // Hanya mengubah field koreksi.
      // Field lokasi dan data presensi lama tetap dipertahankan.
      transaction.update(attendanceRef, {
        status: targetStatus,
        correctedAt: serverTimestamp(),
        correctedBy: normalizedCorrectedBy,
        correctionReason: normalizedReason,
      });
    } else {
      // Dokumen belum ada berarti sebelumnya Tidak Hadir.
      previousStatus = 'tidak_hadir';

      if (targetStatus !== 'hadir') {
        throw new Error(
          'Peserta tanpa dokumen presensi hanya dapat dikoreksi menjadi Hadir.',
        );
      }

      // Membuat dokumen pada path attendance/{uid} yang sama.
      // Tidak membuat koordinat, jarak, atau waktu presensi palsu.
      transaction.set(attendanceRef, {
        uid: normalizedUid,
        nama: normalizedNama,
        status: 'hadir',
        correctedAt: serverTimestamp(),
        correctedBy: normalizedCorrectedBy,
        correctionReason: normalizedReason,
      });
    }

    // Audit trail dibuat dalam transaksi yang sama.
    transaction.set(auditRef, {
      previousStatus,
      newStatus: targetStatus,
      reason: normalizedReason,
      changedBy: normalizedCorrectedBy,
      changedAt: serverTimestamp(),
    });
  });
}