import { collection, onSnapshot, type DocumentData } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';

import { useAcademicCatalog } from '@/features/academic/hooks/use-academic-catalog';
import { useAutoCloseSessions } from '@/features/academic/hooks/use-auto-close-sessions';
import { classDisplayName, mapSession, meetingTitle } from '@/features/academic/mappers';
import { subscribeAllActiveClassMembers } from '@/features/academic/services/class-member-service';
import { COLLECTIONS } from '@/features/academic/types';
import { normalizeFineStatus, type FineStatus } from '@/features/payments/types';
import { db } from '@/lib/firebase';

/**
 * Data dashboard Aslab (FR-27–FR-30), real-time dari Firestore (NFR-06):
 * ruangan, praktikan (`classMembers`), sesi, dan tagihan denda.
 * Tiap sumber gagal sendiri-sendiri tanpa menghentikan sumber lain.
 */

export type DashSessionStatus = 'berlangsung' | 'belum' | 'selesai';

export interface DashSession {
  id: string;
  classId: string | null;
  name: string;
  module: string | null;
  location: string;
  start: Date | null;
  end: Date | null;
  status: DashSessionStatus;
}

export interface DashFine {
  id: string;
  userId: string;
  sessionId: string | null;
  amount: number;
  status: FineStatus;
  createdAt: Date | null;
}

function toDate(value: unknown): Date | null {
  if (value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  return value instanceof Date ? value : null;
}

function readString(data: DocumentData, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

const STATUS: Record<string, DashSessionStatus> = { dibuka: 'berlangsung', ditutup: 'selesai', dijadwalkan: 'belum' };

function permissionMessage(label: string, error: { code?: string; message?: string }): string {
  return error.code === 'permission-denied' || /izin|permission/i.test(error.message ?? '')
    ? `${label}: akses ditolak aturan Firestore.`
    : `${label}: gagal dimuat.`;
}

export interface AslabDashboardData {
  /** Jumlah ruangan (laboratorium fisik). */
  labCount: number | null;
  praktikanCount: number | null;
  sessions: DashSession[];
  fines: DashFine[];
  loading: boolean;
  errors: string[];
}

export function useAslabDashboard(): AslabDashboardData {
  const catalog = useAcademicCatalog();
  const [praktikanCount, setPraktikanCount] = useState<number | null>(null);
  const [rawSessions, setRawSessions] = useState<{ id: string; data: DocumentData }[] | null>(null);
  const [fines, setFines] = useState<DashFine[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const setError = (key: string, message: string | null) =>
    setErrors((previous) => {
      if (!message) {
        if (!(key in previous)) return previous;
        const next = { ...previous };
        delete next[key];
        return next;
      }
      return previous[key] === message ? previous : { ...previous, [key]: message };
    });

  useEffect(() => {
    const unsubscribers = [
      subscribeAllActiveClassMembers(
        (members) => {
          const praktikan = new Set(
            members.filter((member) => member.peran === 'praktikan').map((member) => member.userId),
          );
          setPraktikanCount(praktikan.size);
          setError('members', null);
        },
        (error) => setError('members', permissionMessage('Anggota kelas', error)),
      ),
      onSnapshot(
        collection(db, COLLECTIONS.sessions),
        (snapshot) => {
          setRawSessions(snapshot.docs.map((doc) => ({ id: doc.id, data: doc.data() })));
          setError('sessions', null);
        },
        (error) => {
          setRawSessions([]);
          setError('sessions', permissionMessage('Sesi', error));
        },
      ),
      onSnapshot(
        collection(db, 'fines'),
        (snapshot) => {
          setFines(
            snapshot.docs.map((doc) => {
              const data = doc.data();
              const amount = Number(data.nominal ?? data.amount ?? 0);
              return {
                id: doc.id,
                userId: readString(data, 'userId', 'praktikanId', 'uid') ?? '',
                sessionId: readString(data, 'sessionId', 'sesiId'),
                amount: Number.isFinite(amount) ? amount : 0,
                status: normalizeFineStatus(data.status),
                createdAt: toDate(data.createdAt),
              };
            }),
          );
          setError('fines', null);
        },
        (error) => setError('fines', permissionMessage('Tagihan denda', error)),
      ),
    ];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, []);

  const mappedSessions = useMemo(
    () => (rawSessions ?? []).map(({ id, data }) => mapSession(id, data)),
    [rawSessions],
  );
  // Sesi yang lewat jam selesai ditutup otomatis selama dasbor Aslab terbuka.
  useAutoCloseSessions(mappedSessions);

  const sessions = useMemo<DashSession[]>(
    () =>
      mappedSessions.map((session) => {
        const id = session.id;
        const kelas = catalog.classById.get(session.classId);
        return {
          id,
          classId: session.classId || null,
          name: kelas ? classDisplayName(catalog.mataKuliahById.get(kelas.mataKuliahId), kelas) : 'Sesi praktikum',
          module: meetingTitle(session),
          location: catalog.roomById.get(session.labId)?.nama ?? '-',
          start: session.waktuMulai,
          end: session.waktuSelesai,
          status: STATUS[session.status],
        };
      }),
    [mappedSessions, catalog],
  );

  return {
    labCount: catalog.loading ? null : catalog.rooms.length,
    praktikanCount,
    sessions,
    fines,
    loading: rawSessions === null,
    errors: [...Object.values(errors), ...(catalog.error ? [`Data kelas: ${catalog.error}`] : [])],
  };
}
