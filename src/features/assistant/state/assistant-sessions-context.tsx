import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { formatSessionTimeRange } from '@/utils/session-time';
import { useAuth } from '@/context/AuthContext';
import type { NotificationDispatchResult } from '@/features/notifications/types';
import { isAsprakRole } from '@/types/user';

import type {
  AttendanceRecord,
  PracticumSession,
} from '../types';

import {
  subscribeSessionsByLabIds,
  openSession as openFirebaseSession,
  closeSession as closeFirebaseSession,
  type SessionRecord,
} from '../services/session-service';

import {
  subscribeSessionAttendance,
  type SessionAttendanceRecap,
} from '../services/attendance-service';

import {
  subscribeAsprakLabIds,
  subscribeAsprakLaboratories,
  type AsprakLaboratory,
} from '../services/lab-access-service';

import { useClassCodes } from '@/features/assistant/hooks/use-class-codes';
import { withClassCode } from '@/features/assistant/utils/class-label';

// ==========================================
// TIPE CONTEXT
// ==========================================

type AssistantSessionsContextValue = {
  sessions: PracticumSession[];

  openSession: (
    sessionId: string,
    note?: string,
  ) => Promise<NotificationDispatchResult>;

  closeSession: (
    sessionId: string,
  ) => Promise<void>;
};

const AssistantSessionsContext =
  createContext<AssistantSessionsContextValue | null>(null);

// ==========================================
// PROVIDER
// ==========================================

export function AssistantSessionsProvider({
  children,
}: PropsWithChildren) {
  const {
    user,
    profile,
    loading: authLoading,
  } = useAuth();

  const userId = user?.uid ?? null;
  const isAssistant = isAsprakRole(profile?.role);

  // LABORATORIUM YANG MENJADI TANGGUNG JAWAB ASPRAK
  const [asprakLabIds, setAsprakLabIds] = useState<string[]>([]);

  // KODE KELAS DIBATASI BERDASARKAN LABORATORIUM ASPRAK
  const classCodes = useClassCodes(
    isAssistant && !authLoading,
    asprakLabIds,
  );

  // DATA SESI DARI FIRESTORE
  const [sessionRecords, setSessionRecords] = useState<SessionRecord[]>([]);

  // DATA PRESENSI SETIAP SESI
  const [attendanceBySession, setAttendanceBySession] = useState<
    Record<string, SessionAttendanceRecap[]>
  >({});

  // DATA LOKASI LABORATORIUM
  const [laboratoriesById, setLaboratoriesById] = useState<
    Record<string, AsprakLaboratory>
  >({});

  // ========================================
  // MENDENGARKAN MEMBERSHIP, LAB, SESI,
  // DAN PRESENSI SECARA REAL-TIME
  // ========================================

  useEffect(() => {
    if (authLoading) return;

    if (!userId || !isAssistant) {
      setAsprakLabIds([]);
      setSessionRecords([]);
      setAttendanceBySession({});
      setLaboratoriesById({});
      return;
    }

    let isActive = true;

    let unsubscribeLaboratories: (() => void) | undefined;
    let unsubscribeSessions: (() => void) | undefined;

    let currentLabIds: string[] = [];
    let hasReceivedMemberships = false;

    // Listener presensi untuk setiap sesi.
    const attendanceListeners = new Map<
      string,
      {
        classId: string;
        unsubscribe: () => void;
      }
    >();

    // Membersihkan listener sesi dan presensi.
    function stopSessionListeners() {
      unsubscribeSessions?.();
      unsubscribeSessions = undefined;

      attendanceListeners.forEach((listener) => {
        listener.unsubscribe();
      });

      attendanceListeners.clear();
    }

    // Menghapus data ketika daftar membership berubah.
    function clearDependentData() {
      setSessionRecords([]);
      setAttendanceBySession({});
      setLaboratoriesById({});
    }

    setAsprakLabIds([]);
    clearDependentData();

    // ======================================
    // MEMBERSHIP AKTIF ASPRAK
    // ======================================

    const unsubscribeMemberships = subscribeAsprakLabIds(
      userId,
      (labIds) => {
        if (!isActive) return;

        const normalizedLabIds = Array.from(
          new Set(
            labIds
              .filter((labId) => typeof labId === 'string')
              .map((labId) => labId.trim())
              .filter((labId) => labId.length > 0),
          ),
        ).sort();

        const membershipUnchanged =
          hasReceivedMemberships &&
          currentLabIds.length === normalizedLabIds.length &&
          currentLabIds.every(
            (labId, index) => labId === normalizedLabIds[index],
          );

        if (membershipUnchanged) return;

        hasReceivedMemberships = true;
        currentLabIds = normalizedLabIds;

        setAsprakLabIds(normalizedLabIds);

        // Hentikan listener berdasarkan membership sebelumnya.
        unsubscribeLaboratories?.();
        unsubscribeLaboratories = undefined;

        stopSessionListeners();
        clearDependentData();

        // Tidak ada membership aktif berarti tidak ada data sesi.
        if (normalizedLabIds.length === 0) {
          return;
        }

        // ==================================
        // LABORATORIUM SESUAI MEMBERSHIP
        // ==================================

        unsubscribeLaboratories = subscribeAsprakLaboratories(
          normalizedLabIds,
          (labs) => {
            if (!isActive) return;

            const nextMap: Record<string, AsprakLaboratory> = {};

            labs.forEach((lab) => {
              nextMap[lab.id] = lab;
            });

            setLaboratoriesById(nextMap);
          },
          (error) => {
            if (!isActive) return;

            console.error(
              'Gagal mengambil laboratorium Asprak:',
              error,
            );
          },
        );

        // ==================================
        // SESI HANYA DARI LAB MEMBERSHIP
        // ==================================

        unsubscribeSessions = subscribeSessionsByLabIds(
          normalizedLabIds,
          (data) => {
            if (!isActive) return;

            setSessionRecords(data);

            const activeSessionIds = new Set(
              data.map((item) => item.id),
            );

            // Hentikan listener presensi untuk sesi yang sudah tidak ada.
            for (const [sessionId, listener] of attendanceListeners) {
              const session = data.find(
                (item) => item.id === sessionId,
              );

              if (
                !session ||
                session.classId !== listener.classId
              ) {
                listener.unsubscribe();
                attendanceListeners.delete(sessionId);

                setAttendanceBySession((previous) => {
                  const updated = { ...previous };
                  delete updated[sessionId];
                  return updated;
                });
              }
            }

            // ==================================
            // LISTENER PRESENSI SETIAP SESI
            // ==================================

            data.forEach((session) => {
              if (attendanceListeners.has(session.id)) {
                return;
              }

              const unsubscribe = subscribeSessionAttendance(
                session.id,
                session.classId,
                (records) => {
                  if (!isActive) return;

                  setAttendanceBySession((previous) => ({
                    ...previous,
                    [session.id]: records,
                  }));
                },
                (error) => {
                  if (!isActive) return;

                  console.error(
                    `Gagal mengambil presensi sesi ${session.id}:`,
                    error,
                  );
                },
              );

              attendanceListeners.set(session.id, {
                classId: session.classId,
                unsubscribe,
              });
            });

            // Hapus data presensi sesi yang sudah tidak tersedia.
            setAttendanceBySession((previous) => {
              const updated = { ...previous };

              Object.keys(updated).forEach((sessionId) => {
                if (!activeSessionIds.has(sessionId)) {
                  delete updated[sessionId];
                }
              });

              return updated;
            });
          },
          (error) => {
            if (!isActive) return;

            console.error(
              'Gagal mengambil daftar sesi:',
              error,
            );

            stopSessionListeners();
            setSessionRecords([]);
            setAttendanceBySession({});
          },
        );
      },
      (error) => {
        if (!isActive) return;

        console.error(
          'Gagal mengambil membership Asprak:',
          error,
        );

        currentLabIds = [];
        setAsprakLabIds([]);
        unsubscribeLaboratories?.();
        unsubscribeLaboratories = undefined;

        stopSessionListeners();
        clearDependentData();
      },
    );

    // ========================================
    // MEMBERSIHKAN LISTENER
    // ========================================

    return () => {
      isActive = false;

      unsubscribeMemberships();
      unsubscribeLaboratories?.();

      stopSessionListeners();
    };
  }, [authLoading, userId, isAssistant]);

  // ========================================
  // MENGUBAH DATA FIREBASE MENJADI DATA UI
  // ========================================

  const sessions = useMemo<PracticumSession[]>(() => {
    return sessionRecords.map((session) => {
      const attendanceRecords =
        attendanceBySession[session.id] ?? [];

      const attendances: AttendanceRecord[] =
        attendanceRecords
          .filter((item) => item.hadir)
          .map((item) => ({
            uid: item.uid,
            nama: item.nama,
            waktu: item.waktu ?? '-',
          }));

      const linkedLab = session.labId
        ? laboratoriesById[session.labId]
        : undefined;

      const resolvedLabName =
        linkedLab?.name ?? session.labName ?? null;

      const displayLocation =
        resolvedLabName || session.classRoom || '-';

      return {
        id: session.id,
        classId: session.classId,
        practicumName: withClassCode(
          session.practicumName,
          classCodes.get(session.classId),
        ),
        moduleTitle: session.moduleTitle,
        classRoom: displayLocation,
        labId: session.labId ?? null,
        labName: resolvedLabName,
        labRadius: linkedLab?.radius ?? null,
        scheduleTime: session.waktuMulai
          ? formatSessionTimeRange(
              session.waktuMulai,
              session.waktuSelesai,
            )
          : session.scheduleTime,
        waktuMulai: session.waktuMulai,
        waktuSelesai: session.waktuSelesai,
        status: session.status,
        sessionNote: session.sessionNote ?? '',
        attendances,
      };
    });
  }, [
    sessionRecords,
    attendanceBySession,
    laboratoriesById,
    classCodes,
  ]);

  // ========================================
  // MEMBUKA SESI
  // ========================================

  const openSession = useCallback(
    async (sessionId: string, note?: string) => {
      return openFirebaseSession(sessionId, note);
    },
    [],
  );

  // ========================================
  // MENUTUP SESI
  // ========================================

  const closeSession = useCallback(
    async (sessionId: string) => {
      await closeFirebaseSession(sessionId);
    },
    [],
  );

  // ========================================
  // VALUE CONTEXT
  // ========================================

  const value = useMemo<AssistantSessionsContextValue>(
    () => ({
      sessions,
      openSession,
      closeSession,
    }),
    [sessions, openSession, closeSession],
  );

  return (
    <AssistantSessionsContext.Provider value={value}>
      {children}
    </AssistantSessionsContext.Provider>
  );
}

// ==========================================
// CUSTOM HOOK
// ==========================================

export function useAssistantSessions() {
  const context = useContext(AssistantSessionsContext);

  if (!context) {
    throw new Error(
      'useAssistantSessions must be used within AssistantSessionsProvider',
    );
  }

  return context;
}
