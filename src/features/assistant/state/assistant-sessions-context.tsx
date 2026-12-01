import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { useAuth } from '@/context/AuthContext';
import { useAutoCloseSessions } from '@/features/academic/hooks/use-auto-close-sessions';
import { classDisplayName, jadwalLabel, meetingTitle } from '@/features/academic/mappers';
import { subscribeMataKuliah, subscribeRooms } from '@/features/academic/services/catalog-service';
import { subscribeMembershipsByUser } from '@/features/academic/services/class-member-service';
import { subscribeClassesByIds } from '@/features/academic/services/class-service';
import {
  closeSession as closeFirebaseSession,
  openSession as openFirebaseSession,
  subscribeSessionsByClassIds,
} from '@/features/academic/services/session-service';
import type { MataKuliah, PracticumClass, Room, Session } from '@/features/academic/types';
import { notifySessionOpened } from '@/features/notifications/services/notification-triggers';
import type { NotificationDispatchResult } from '@/features/notifications/types';
import { isAsprakRole } from '@/types/user';
import { formatSessionTimeRange } from '@/utils/session-time';

import { subscribeSessionAttendance, type SessionAttendanceRecap } from '../services/attendance-service';
import type { AttendanceRecord, PracticumSession } from '../types';

/**
 * Data Asprak: kelas yang diampu (`classMembers` peran asprak), katalog mata kuliah & ruangan,
 * sesi semua kelas tersebut, dan rekap presensi tiap sesi. Semua real-time.
 */
type AssistantSessionsContextValue = {
  /** Kelas yang diampu, urut kode. */
  classes: PracticumClass[];
  classById: Map<string, PracticumClass>;
  mataKuliahById: Map<string, MataKuliah>;
  roomById: Map<string, Room>;
  /** Sesi mentah (struktur Firestore). */
  sessionRecords: Session[];
  /** Sesi siap tampil. */
  sessions: PracticumSession[];
  /** Rekap presensi per sesi. */
  attendanceBySession: Record<string, SessionAttendanceRecap[]>;
  loading: boolean;
  error: string;
  /** "Sistem Operasi E2". */
  className: (classId: string) => string;
  openSession: (sessionId: string, note?: string) => Promise<NotificationDispatchResult>;
  closeSession: (sessionId: string) => Promise<void>;
};

const AssistantSessionsContext = createContext<AssistantSessionsContextValue | null>(null);

export function AssistantSessionsProvider({ children }: PropsWithChildren) {
  const { user, profile, loading: authLoading } = useAuth();
  const userId = user?.uid ?? null;
  const enabled = !authLoading && Boolean(userId) && isAsprakRole(profile?.role);

  const [classIds, setClassIds] = useState<string[] | null>(null);
  const [classes, setClasses] = useState<PracticumClass[]>([]);
  const [mataKuliah, setMataKuliah] = useState<MataKuliah[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [sessionRecords, setSessionRecords] = useState<Session[] | null>(null);
  const [attendanceBySession, setAttendanceBySession] = useState<Record<string, SessionAttendanceRecap[]>>({});
  const [error, setError] = useState('');

  // Keanggotaan asprak -> daftar kelas.
  useEffect(() => {
    if (!enabled || !userId) {
      setClassIds(null);
      return;
    }
    return subscribeMembershipsByUser(
      userId,
      (members) => {
        const next = [...new Set(members.map((member) => member.classId))].sort();
        setClassIds((previous) => (previous && previous.join('|') === next.join('|') ? previous : next));
      },
      (err) => setError(err.message),
      'asprak',
    );
  }, [enabled, userId]);

  // Katalog mata kuliah & ruangan.
  useEffect(() => {
    if (!enabled) return;
    const onError = (err: Error) => setError(err.message);
    const unsubscribers = [subscribeMataKuliah(setMataKuliah, onError), subscribeRooms(setRooms, onError)];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [enabled]);

  // Dokumen kelas & sesinya.
  useEffect(() => {
    if (!classIds) {
      setClasses([]);
      setSessionRecords(classIds === null ? null : []);
      return;
    }
    const onError = (err: Error) => setError(err.message);
    const unsubscribers = [
      subscribeClassesByIds(classIds, setClasses, onError),
      subscribeSessionsByClassIds(classIds, setSessionRecords, onError),
    ];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [classIds]);

  // Rekap presensi per sesi (listener dibuat ulang hanya bila daftar sesi berubah).
  const sessionKey = (sessionRecords ?? []).map((item) => `${item.id}:${item.classId}`).join('|');
  useEffect(() => {
    const records = sessionRecords ?? [];
    setAttendanceBySession({});
    const unsubscribers = records.map((session) =>
      subscribeSessionAttendance(
        session.id,
        session.classId,
        (recap) => setAttendanceBySession((previous) => ({ ...previous, [session.id]: recap })),
        (err) => console.warn(`Presensi sesi ${session.id} gagal dimuat:`, err.message),
      ),
    );
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey]);

  // Sesi yang lewat jam selesai ditutup otomatis selama aplikasi Asprak terbuka.
  useAutoCloseSessions(sessionRecords ?? [], enabled);

  const classById = useMemo(() => new Map(classes.map((item) => [item.id, item])), [classes]);
  const mataKuliahById = useMemo(() => new Map(mataKuliah.map((item) => [item.kode, item])), [mataKuliah]);
  const roomById = useMemo(() => new Map(rooms.map((item) => [item.id, item])), [rooms]);

  const className = useCallback(
    (classId: string) => {
      const kelas = classById.get(classId);
      return kelas ? classDisplayName(mataKuliahById.get(kelas.mataKuliahId), kelas) : 'Praktikum';
    },
    [classById, mataKuliahById],
  );

  const sessions = useMemo<PracticumSession[]>(
    () =>
      (sessionRecords ?? []).map((session) => {
        const room = roomById.get(session.labId);
        const kelas = classById.get(session.classId);
        const attendances: AttendanceRecord[] = (attendanceBySession[session.id] ?? [])
          .filter((item) => item.hadir)
          .map((item) => ({ uid: item.uid, nama: item.nama, waktu: item.waktu ?? '-' }));
        return {
          id: session.id,
          classId: session.classId,
          practicumName: className(session.classId),
          moduleTitle: meetingTitle(session),
          classRoom: room?.nama ?? '-',
          labId: session.labId || null,
          labName: room?.nama ?? null,
          labRadius: room?.radius ?? null,
          scheduleTime: session.waktuMulai
            ? formatSessionTimeRange(session.waktuMulai, session.waktuSelesai)
            : jadwalLabel(kelas?.jadwal ?? null),
          waktuMulai: session.waktuMulai,
          waktuSelesai: session.waktuSelesai,
          status: session.status,
          sessionNote: session.catatan,
          attendances,
        };
      }),
    [sessionRecords, roomById, classById, attendanceBySession, className],
  );

  const openSession = useCallback(
    async (sessionId: string, note?: string) => {
      if (!userId) throw new Error('Sesi login berakhir. Masuk ulang terlebih dahulu.');
      await openFirebaseSession(sessionId, userId, note);
      return notifySessionOpened(sessionId);
    },
    [userId],
  );

  const closeSession = useCallback(
    async (sessionId: string) => {
      if (!userId) throw new Error('Sesi login berakhir. Masuk ulang terlebih dahulu.');
      await closeFirebaseSession(sessionId, userId);
    },
    [userId],
  );

  const value = useMemo<AssistantSessionsContextValue>(
    () => ({
      classes,
      classById,
      mataKuliahById,
      roomById,
      sessionRecords: sessionRecords ?? [],
      sessions,
      attendanceBySession,
      loading: enabled && (classIds === null || sessionRecords === null) && !error,
      error,
      className,
      openSession,
      closeSession,
    }),
    [classes, classById, mataKuliahById, roomById, sessionRecords, sessions, attendanceBySession, enabled, classIds, error, className, openSession, closeSession],
  );

  return <AssistantSessionsContext.Provider value={value}>{children}</AssistantSessionsContext.Provider>;
}

export function useAssistantSessions() {
  const context = useContext(AssistantSessionsContext);
  if (!context) throw new Error('useAssistantSessions must be used within AssistantSessionsProvider');
  return context;
}
