import { useEffect, useState } from 'react';

import {
  subscribeSessionAttendance,
  type SessionAttendanceRecap,
} from '@/features/assistant/services/attendance-service';
import { subscribeLeaveRequestsBySessionIds } from '@/features/assistant/services/leave-service';

export type AttendanceStatus = 'hadir' | 'izin' | 'tidak_hadir';

/**
 * Status izin yang diterima selalu diprioritaskan.
 * Praktikan dengan izin diterima tercatat sebagai excused absence,
 * bukan hadir, meskipun terdapat dokumen presensi.
 */
export function attendanceStatus(
  record: SessionAttendanceRecap,
  excusedUids: ReadonlySet<string>,
): AttendanceStatus {
  if (excusedUids.has(record.uid)) return 'izin';
  if (record.statusPresensi === 'izin') return 'izin';
  if (record.hadir) return 'hadir';
  return 'tidak_hadir';
}

/** Daftar peserta kelas beserta status presensinya pada satu sesi (real-time). */
export function useSessionAttendance(
  sessionId: string,
  classId: string | undefined,
) {
  const [records, setRecords] = useState<SessionAttendanceRecap[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!classId) {
      setRecords([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    return subscribeSessionAttendance(
      sessionId,
      classId,
      (data) => {
        setRecords(data);
        setLoading(false);
      },
      (firebaseError) => {
        console.error('Gagal mengambil rekap presensi:', firebaseError);
        setError('Rekap kehadiran tidak dapat dimuat.');
        setLoading(false);
      },
    );
  }, [sessionId, classId]);

  return { records, loading, error };
}

/**
 * UID Praktikan dengan izin diterima, dikelompokkan berdasarkan sesi.
 *
 * Query hanya dilakukan pada sesi yang diberikan agar sesuai
 * dengan pembatasan akses Asprak pada Firestore Rules.
 */
export function useExcusedBySession(
  sessionIds: string[],
  enabled = true,
): Map<string, Set<string>> {
  const [map, setMap] = useState<Map<string, Set<string>>>(() => new Map());

  // Gunakan string stabil agar array baru dari pemanggil
  // tidak menyebabkan listener dibuat ulang setiap render.
  const sessionIdsKey = JSON.stringify(
    Array.from(
      new Set(
        sessionIds
          .filter((id) => typeof id === 'string')
          .map((id) => id.trim())
          .filter(Boolean),
      ),
    ).sort(),
  );

  useEffect(() => {
    if (!enabled) {
      setMap(new Map());
      return;
    }

    const normalizedSessionIds = JSON.parse(sessionIdsKey) as string[];

    if (normalizedSessionIds.length === 0) {
      setMap(new Map());
      return;
    }

    let active = true;

    setMap(new Map());

    const unsubscribe = subscribeLeaveRequestsBySessionIds(
      normalizedSessionIds,
      (requests) => {
        if (!active) return;

        const next = new Map<string, Set<string>>();

        for (const request of requests) {
          if (
            request.status !== 'diterima' ||
            !request.sessionId ||
            !request.uid
          ) {
            continue;
          }

          const uids = next.get(request.sessionId) ?? new Set<string>();

          uids.add(request.uid);
          next.set(request.sessionId, uids);
        }

        setMap(next);
      },
      (firebaseError) => {
        if (!active) return;

        console.error(
          'Gagal mengambil pengajuan izin Asprak:',
          firebaseError,
        );

        setMap(new Map());
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [enabled, sessionIdsKey]);

  return map;
}

/** Set kosong bersama untuk sesi tanpa izin yang diterima. */
export const NO_EXCUSED: ReadonlySet<string> = new Set();
