import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';

import { classDisplayName, jadwalLabel, mapClass, mapMataKuliah, mapRoom, mapSession, meetingTitle } from '@/features/academic/mappers';
import { subscribeMataKuliah, subscribeRooms } from '@/features/academic/services/catalog-service';
import { subscribeMembershipsByUser } from '@/features/academic/services/class-member-service';
import { subscribeClassesByIds } from '@/features/academic/services/class-service';
import { subscribeSessionsByClassIds } from '@/features/academic/services/session-service';
import { COLLECTIONS, type MataKuliah, type PracticumClass, type Room, type Session } from '@/features/academic/types';
import { mapPraktikanFirestoreError } from '@/features/praktikan/services/firestore-helpers';
import type { FirestoreSessionStatus, PraktikanClass, PraktikanSession } from '@/features/praktikan/types';
import { db } from '@/lib/firebase';
import { formatSessionTimeRange } from '@/utils/session-time';

export { mapPraktikanFirestoreError };

/**
 * Data Praktikan:
 * - kelas yang diikuti = `classMembers` aktif dengan peran praktikan;
 * - sesi = `sessions` dengan `classId` kelas tersebut;
 * - nama mata kuliah & ruangan dari `mataKuliah` dan `laboratories`.
 */
export interface PraktikanSessionsPayload {
  classes: PraktikanClass[];
  sessions: PraktikanSession[];
  totalClassCount: number;
}

const STATUS_SORT_ORDER: Record<FirestoreSessionStatus, number> = { dibuka: 0, dijadwalkan: 1, ditutup: 2 };

function sortSessions(sessions: PraktikanSession[]): PraktikanSession[] {
  return [...sessions].sort((a, b) => {
    const statusDiff = STATUS_SORT_ORDER[a.status] - STATUS_SORT_ORDER[b.status];
    if (statusDiff !== 0) return statusDiff;
    const aTime = a.waktuMulai?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const bTime = b.waktuMulai?.getTime() ?? Number.MAX_SAFE_INTEGER;
    if (aTime !== bTime) return aTime - bTime;
    return a.practicumName.localeCompare(b.practicumName, 'id');
  });
}

export function toPraktikanClass(kelas: PracticumClass, mk: MataKuliah | undefined, room: Room | undefined): PraktikanClass {
  return {
    id: kelas.id,
    practicumName: mk?.nama ?? kelas.mataKuliahId,
    className: kelas.kelas,
    name: classDisplayName(mk, kelas),
    code: kelas.kode,
    classRoom: room?.nama,
    description: jadwalLabel(kelas.jadwal),
  };
}

export function toPraktikanSession(
  session: Session,
  kelas: PracticumClass | undefined,
  mk: MataKuliah | undefined,
  room: Room | undefined,
): PraktikanSession {
  return {
    id: session.id,
    classId: session.classId,
    labId: session.labId || undefined,
    practicumName: kelas ? classDisplayName(mk, kelas) : 'Praktikum',
    className: kelas?.kelas,
    classCode: kelas?.kode,
    moduleTitle: meetingTitle(session),
    pertemuanKe: session.pertemuanKe,
    materi: session.materi,
    classRoom: room?.nama ?? '-',
    scheduleTime: session.waktuMulai
      ? formatSessionTimeRange(session.waktuMulai, session.waktuSelesai)
      : jadwalLabel(kelas?.jadwal ?? null),
    waktuMulai: session.waktuMulai,
    waktuSelesai: session.waktuSelesai,
    status: session.status,
    sessionNote: session.catatan,
    gracePeriodMenit: session.gracePeriodMenit,
    nominalDenda: session.nominalDenda,
    createdAt: session.createdAt,
    openedAt: session.openedAt,
    closedAt: session.closedAt,
  };
}

/** Kelas & sesi Praktikan secara real-time. */
export function subscribePraktikanSessions(
  uid: string,
  onData: (payload: PraktikanSessionsPayload) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  let active = true;
  let classIds: string[] | null = null;
  let classes: PracticumClass[] | null = null;
  let sessions: Session[] | null = null;
  let mataKuliah: Map<string, MataKuliah> | null = null;
  let rooms: Map<string, Room> | null = null;
  let classUnsubs: Unsubscribe[] = [];

  const fail = (error: unknown) => {
    if (active) onError(mapPraktikanFirestoreError(error));
  };

  const emit = () => {
    if (!active || classIds === null || classes === null || sessions === null || !mataKuliah || !rooms) return;
    const mk = mataKuliah;
    const rm = rooms;
    const byId = new Map(classes.map((item) => [item.id, item]));
    onData({
      classes: classes.map((kelas) => toPraktikanClass(kelas, mk.get(kelas.mataKuliahId), rm.get(kelas.labId))),
      sessions: sortSessions(
        sessions.map((session) => {
          const kelas = byId.get(session.classId);
          return toPraktikanSession(session, kelas, kelas ? mk.get(kelas.mataKuliahId) : undefined, rm.get(session.labId));
        }),
      ),
      totalClassCount: classIds.length,
    });
  };

  const unsubs: Unsubscribe[] = [
    subscribeMataKuliah((list) => {
      mataKuliah = new Map(list.map((item) => [item.kode, item]));
      emit();
    }, fail),
    subscribeRooms((list) => {
      rooms = new Map(list.map((item) => [item.id, item]));
      emit();
    }, fail),
    subscribeMembershipsByUser(
      uid,
      (members) => {
        const next = [...new Set(members.map((member) => member.classId))].sort();
        if (classIds && classIds.join('|') === next.join('|')) return;
        classIds = next;
        classes = null;
        sessions = null;
        classUnsubs.forEach((unsubscribe) => unsubscribe());
        classUnsubs = [
          subscribeClassesByIds(next, (list) => {
            classes = list;
            emit();
          }, fail),
          subscribeSessionsByClassIds(next, (list) => {
            sessions = list;
            emit();
          }, fail),
        ];
      },
      fail,
      'praktikan',
    ),
  ];

  return () => {
    active = false;
    unsubs.forEach((unsubscribe) => unsubscribe());
    classUnsubs.forEach((unsubscribe) => unsubscribe());
  };
}

/** Satu sesi beserta kelas, mata kuliah, dan ruangannya secara real-time. */
export function subscribeSessionById(
  sessionId: string,
  onData: (session: PraktikanSession | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const trimmedId = sessionId.trim();
  if (!trimmedId) throw new Error('ID sesi wajib diisi.');

  let active = true;
  let session: Session | null | undefined;
  let kelas: PracticumClass | null | undefined;
  let mk: MataKuliah | null | undefined;
  let room: Room | null | undefined;
  let classUnsub: Unsubscribe | null = null;
  let mkUnsub: Unsubscribe | null = null;
  let roomUnsub: Unsubscribe | null = null;
  let classKey = '';
  let mkKey = '';
  let roomKey = '';

  const fail = (error: unknown) => {
    if (active) onError(mapPraktikanFirestoreError(error));
  };
  const emit = () => {
    if (!active || session === undefined) return;
    if (session === null) {
      onData(null);
      return;
    }
    if (kelas === undefined || room === undefined || (kelas && mk === undefined)) return;
    onData(toPraktikanSession(session, kelas ?? undefined, mk ?? undefined, room ?? undefined));
  };

  const watchMk = (id: string) => {
    if (id === mkKey) return;
    mkKey = id;
    mkUnsub?.();
    mk = undefined;
    if (!id) {
      mk = null;
      return;
    }
    mkUnsub = onSnapshot(doc(db, COLLECTIONS.mataKuliah, id), (snap) => {
      mk = snap.exists() ? mapMataKuliah(snap.id, snap.data()) : null;
      emit();
    }, fail);
  };

  const watchClass = (id: string) => {
    if (id === classKey) return;
    classKey = id;
    classUnsub?.();
    kelas = undefined;
    if (!id) {
      kelas = null;
      watchMk('');
      return;
    }
    classUnsub = onSnapshot(doc(db, COLLECTIONS.classes, id), (snap) => {
      kelas = snap.exists() ? mapClass(snap.id, snap.data()) : null;
      watchMk(kelas?.mataKuliahId ?? '');
      emit();
    }, fail);
  };

  const watchRoom = (id: string) => {
    if (id === roomKey) return;
    roomKey = id;
    roomUnsub?.();
    room = undefined;
    if (!id) {
      room = null;
      return;
    }
    roomUnsub = onSnapshot(doc(db, COLLECTIONS.rooms, id), (snap) => {
      room = snap.exists() ? mapRoom(snap.id, snap.data()) : null;
      emit();
    }, fail);
  };

  const sessionUnsub = onSnapshot(
    doc(db, COLLECTIONS.sessions, trimmedId),
    (snap) => {
      session = snap.exists() ? mapSession(snap.id, snap.data()) : null;
      watchClass(session?.classId ?? '');
      watchRoom(session?.labId ?? '');
      emit();
    },
    fail,
  );

  return () => {
    active = false;
    sessionUnsub();
    classUnsub?.();
    mkUnsub?.();
    roomUnsub?.();
  };
}
