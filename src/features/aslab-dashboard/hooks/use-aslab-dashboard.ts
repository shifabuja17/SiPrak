import { collection, onSnapshot, type DocumentData } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';

import { useClassCodes } from '@/features/assistant/hooks/use-class-codes';
import { withClassCode } from '@/features/assistant/utils/class-label';
import { normalizeFineStatus, type FineStatus } from '@/features/payments/types';
import { formatMeetingTitle } from '@/features/praktikan/utils/format';
import { db } from '@/lib/firebase';
import { subscribeAllActiveLabMembers, subscribeAllLaboratories } from '@/services/lab-members-service';
import { LAB_MEMBER_ROLES } from '@/types/laboratory';

/**
 * Data dashboard Aslab (FR-27–FR-30), real-time dari Firestore (NFR-06):
 * laboratorium & praktikan (koleksi P1), sesi (P2/Sprint 3) dan tagihan denda (P2).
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

function sessionStatus(raw: unknown): DashSessionStatus {
  if (raw === 'dibuka') return 'berlangsung';
  if (raw === 'ditutup') return 'selesai';
  return 'belum';
}

function permissionMessage(label: string, error: { code?: string; message?: string }): string {
  return error.code === 'permission-denied' || /izin|permission/i.test(error.message ?? '')
    ? `${label}: akses ditolak aturan Firestore.`
    : `${label}: gagal dimuat.`;
}

export interface AslabDashboardData {
  labCount: number | null;
  praktikanCount: number | null;
  sessions: DashSession[];
  fines: DashFine[];
  loading: boolean;
  errors: string[];
}

export function useAslabDashboard(): AslabDashboardData {
  const classCodes = useClassCodes();
  const [labCount, setLabCount] = useState<number | null>(null);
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
      subscribeAllLaboratories(
        (labs) => {
          setLabCount(labs.length);
          setError('labs', null);
        },
        (error) => setError('labs', permissionMessage('Laboratorium', error)),
      ),
      subscribeAllActiveLabMembers(
        (members) => {
          const praktikan = new Set(
            members.filter((member) => member.peran === LAB_MEMBER_ROLES.PRAKTIKAN).map((member) => member.userId),
          );
          setPraktikanCount(praktikan.size);
          setError('members', null);
        },
        (error) => setError('members', permissionMessage('Anggota laboratorium', error)),
      ),
      onSnapshot(
        collection(db, 'sessions'),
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

  const sessions = useMemo<DashSession[]>(
    () =>
      (rawSessions ?? []).map(({ id, data }) => {
        const classId = readString(data, 'classId');
        const moduleTitle = readString(data, 'moduleTitle', 'topic', 'title');
        return {
          id,
          classId,
          name:
            withClassCode(readString(data, 'practicumName', 'className') ?? 'Sesi praktikum', classId ? classCodes.get(classId) : null) ||
            'Sesi praktikum',
          module: moduleTitle ? formatMeetingTitle(moduleTitle) : null,
          location: readString(data, 'classRoom', 'labName', 'room') ?? '-',
          start: toDate(data.waktuMulai),
          end: toDate(data.waktuSelesai),
          status: sessionStatus(data.status),
        };
      }),
    [rawSessions, classCodes],
  );

  return {
    labCount,
    praktikanCount,
    sessions,
    fines,
    loading: rawSessions === null,
    errors: Object.values(errors),
  };
}
