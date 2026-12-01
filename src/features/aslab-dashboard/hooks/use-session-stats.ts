import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';

import { subscribeActiveClassMembers } from '@/features/academic/services/class-member-service';
import { db } from '@/lib/firebase';

/**
 * Rekap kehadiran untuk sesi yang sedang tampil (bukan semua sesi, agar ringan):
 * hadir & terlambat dari `sessions/{id}/attendance`, izin diterima dari `leaveRequests`,
 * jumlah peserta dari praktikan aktif `classMembers`. Real-time.
 */

export interface SessionStats {
  hadir: number;
  terlambat: number;
  izin: number;
  /** Jumlah peserta kelas; null bila belum terbaca. */
  total: number | null;
}

const EMPTY: SessionStats = { hadir: 0, terlambat: 0, izin: 0, total: null };

export function useSessionStats(
  sessions: readonly { id: string; classId: string | null }[],
): Record<string, SessionStats> {
  const sessionKey = sessions.map((session) => session.id).join('|');
  const classKey = [...new Set(sessions.map((session) => session.classId).filter(Boolean))].join('|');

  const [attendance, setAttendance] = useState<Record<string, { hadir: number; terlambat: number; izinManual: number }>>({});
  const [leaves, setLeaves] = useState<Record<string, number>>({});
  const [memberCounts, setMemberCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    const ids = sessionKey ? sessionKey.split('|') : [];
    const unsubscribers = ids.map((id) =>
      onSnapshot(
        collection(db, 'sessions', id, 'attendance'),
        (snapshot) => {
          let hadir = 0;
          let terlambat = 0;
          let izinManual = 0;
          for (const doc of snapshot.docs) {
            const data = doc.data();
            if (data.status === 'tidak_hadir') continue;
            // Izin yang dicatat manual Asprak dihitung sebagai izin, bukan hadir.
            if (data.status === 'izin') {
              izinManual += 1;
              continue;
            }
            hadir += 1;
            if (data.isLate === true) terlambat += 1;
          }
          setAttendance((previous) => ({ ...previous, [id]: { hadir, terlambat, izinManual } }));
        },
        () => undefined,
      ),
    );
    if (ids.length) {
      unsubscribers.push(
        onSnapshot(
          query(collection(db, 'leaveRequests'), where('sessionId', 'in', ids.slice(0, 30))),
          (snapshot) => {
            const counts: Record<string, number> = {};
            for (const doc of snapshot.docs) {
              const data = doc.data();
              if (data.status === 'diterima' && typeof data.sessionId === 'string') {
                counts[data.sessionId] = (counts[data.sessionId] ?? 0) + 1;
              }
            }
            setLeaves(counts);
          },
          () => undefined,
        ),
      );
    }
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [sessionKey]);

  useEffect(() => {
    const classIds = classKey ? classKey.split('|') : [];
    const unsubscribers = classIds.map((classId) =>
      subscribeActiveClassMembers(
        classId,
        (members) => setMemberCounts((previous) => ({ ...previous, [classId]: members.length })),
        () => undefined,
        'praktikan',
      ),
    );
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [classKey]);

  return useMemo(() => {
    const result: Record<string, SessionStats> = {};
    for (const session of sessions) {
      const present = attendance[session.id];
      result[session.id] = {
        ...EMPTY,
        hadir: present?.hadir ?? 0,
        terlambat: present?.terlambat ?? 0,
        izin: (leaves[session.id] ?? 0) + (present?.izinManual ?? 0),
        total: session.classId ? memberCounts[session.classId] ?? null : null,
      };
    }
    return result;
  }, [sessions, attendance, leaves, memberCounts]);
}
