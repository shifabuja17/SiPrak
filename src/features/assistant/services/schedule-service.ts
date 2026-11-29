import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/lib/firebase';
import { notifyScheduleChanged } from '@/features/notifications/services/notification-triggers';
import type { NotificationDispatchResult } from '@/features/notifications/types';
import { diffScheduleChanges } from '@/features/notifications/utils/schedule-diff';

export interface PracticumSchedule {
  id: string;
  classId: string;
  labId: string | null;
  practicumName: string;
  moduleTitle?: string;
  classRoom: string;
  scheduleTime: string;
  createdBy: string;
}

export interface ScheduleInput {
  classId: string;
  labId: string;
  practicumName: string;
  classRoom: string;
  scheduleTime: string;
}

const schedulesRef = collection(db, 'schedules');

// ==========================================
// MAPPING DATA JADWAL
// ==========================================

function mapScheduleRecord(
  id: string,
  data: Record<string, any>,
): PracticumSchedule {
  return {
    id,
    classId: data.classId ?? '',
    labId: typeof data.labId === 'string' ? data.labId : null,
    practicumName: data.practicumName ?? '',
    moduleTitle: data.moduleTitle,
    classRoom: data.classRoom ?? '',
    scheduleTime: data.scheduleTime ?? '',
    createdBy: data.createdBy ?? '',
  };
}

function getCreatedAtMillis(data: Record<string, any>): number {
  const value = data.createdAt;

  if (value && typeof value.toMillis === 'function') {
    return value.toMillis();
  }

  if (value instanceof Date) {
    return value.getTime();
  }

  return 0;
}

// ==========================================
// MEMBACA SEMUA JADWAL
// KOMPATIBILITAS PEMANGGIL LAMA
// ==========================================

export function subscribeSchedules(
  onData: (schedules: PracticumSchedule[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const schedulesQuery = query(
    schedulesRef,
    orderBy('createdAt', 'desc'),
  );

  return onSnapshot(
    schedulesQuery,
    (snapshot) => {
      const schedules = snapshot.docs.map((item) =>
        mapScheduleRecord(item.id, item.data()),
      );

      onData(schedules);
    },
    onError,
  );
}

// ==========================================
// MEMBACA JADWAL BERDASARKAN LAB ASPRAK
// FR-14
// ==========================================

export function subscribeSchedulesByLabIds(
  labIds: string[],
  onData: (schedules: PracticumSchedule[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const validLabIds = Array.from(
    new Set(
      labIds
        .filter((labId) => typeof labId === 'string')
        .map((labId) => labId.trim())
        .filter((labId) => labId.length > 0),
    ),
  );

  if (validLabIds.length === 0) {
    onData([]);
    return () => {};
  }

  let active = true;

  const schedulesByLabId = new Map<
    string,
    Map<string, { schedule: PracticumSchedule; createdAt: number }>
  >();

  const readyLabIds = new Set<string>();

  function emitSchedules() {
    if (!active || readyLabIds.size !== validLabIds.length) {
      return;
    }

    const schedules = validLabIds.flatMap((labId) =>
      Array.from(schedulesByLabId.get(labId)?.values() ?? []),
    );

    schedules.sort((a, b) => b.createdAt - a.createdAt);

    onData(schedules.map((item) => item.schedule));
  }

  const unsubscribers = validLabIds.map((labId) => {
    const labSchedulesQuery = query(
      schedulesRef,
      where('labId', '==', labId),
    );

    return onSnapshot(
      labSchedulesQuery,
      (snapshot) => {
        if (!active) return;

        const nextSchedules = new Map<
          string,
          { schedule: PracticumSchedule; createdAt: number }
        >();

        snapshot.docs.forEach((item) => {
          const data = item.data();

          if (data.labId !== labId) return;

          nextSchedules.set(item.id, {
            schedule: mapScheduleRecord(item.id, data),
            createdAt: getCreatedAtMillis(data),
          });
        });

        schedulesByLabId.set(labId, nextSchedules);
        readyLabIds.add(labId);

        emitSchedules();
      },
      (error) => {
        if (active) onError(error);
      },
    );
  });

  return () => {
    active = false;

    unsubscribers.forEach((unsubscribe) => unsubscribe());

    schedulesByLabId.clear();
    readyLabIds.clear();
  };
}

// ==========================================
// MENAMBAHKAN JADWAL
// ==========================================

export async function createSchedule(
  input: ScheduleInput,
  createdBy: string,
): Promise<void> {
  if (!createdBy.trim()) {
    throw new Error('Identitas asisten tidak ditemukan.');
  }

  const validInput = validateScheduleInput(input);

  await addDoc(schedulesRef, {
    ...validInput,
    createdBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

// ==========================================
// VALIDASI JADWAL
// ==========================================

function validateScheduleInput(input: ScheduleInput): ScheduleInput {
  const classId = input.classId.trim();
  const labId = input.labId.trim();
  const practicumName = input.practicumName.trim();
  const classRoom = input.classRoom.trim();
  const scheduleTime = input.scheduleTime.trim();

  if (!classId) {
    throw new Error('ID kelas wajib diisi.');
  }

  if (!labId) {
    throw new Error('ID laboratorium wajib diisi.');
  }

  if (!practicumName) {
    throw new Error('Nama praktikum wajib diisi.');
  }

  if (!classRoom) {
    throw new Error('Lokasi laboratorium wajib diisi.');
  }

  if (!scheduleTime) {
    throw new Error('Jadwal praktikum wajib diisi.');
  }

  return {
    classId,
    labId,
    practicumName,
    classRoom,
    scheduleTime,
  };
}

// ==========================================
// MENGUBAH JADWAL
// ==========================================

export async function updateSchedule(
  scheduleId: string,
  input: ScheduleInput,
): Promise<NotificationDispatchResult | null> {
  if (!scheduleId.trim()) {
    throw new Error('ID jadwal tidak valid.');
  }

  const validInput = validateScheduleInput(input);
  const scheduleRef = doc(db, 'schedules', scheduleId);
  const beforeSnapshot = await getDoc(scheduleRef);

  const before = beforeSnapshot.exists()
    ? beforeSnapshot.data()
    : null;

  await updateDoc(scheduleRef, {
    ...validInput,
    updatedAt: serverTimestamp(),
  });

  // FR-20: notifikasi hanya dikirim jika ada perubahan berarti.
  if (!before) return null;

  const changes = diffScheduleChanges(before, validInput);

  if (changes.length === 0) return null;

  return notifyScheduleChanged({
    classIds: [
      typeof before.classId === 'string' ? before.classId : '',
      validInput.classId,
    ],
    practicumName: validInput.practicumName,
    changes,
    scheduleId,
  });
}

// ==========================================
// MENGHAPUS JADWAL
// ==========================================

export async function deleteSchedule(
  scheduleId: string,
): Promise<void> {
  await deleteDoc(doc(db, 'schedules', scheduleId));
}
