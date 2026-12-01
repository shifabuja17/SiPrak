import { collection, onSnapshot, query, where, type Unsubscribe } from 'firebase/firestore';

import { classDisplayName, jadwalLabel, mapClass, mapSession, meetingTitle } from '@/features/academic/mappers';
import { subscribeMataKuliah } from '@/features/academic/services/catalog-service';
import { COLLECTIONS, type MataKuliah, type PracticumClass, type Session, type SessionStatus } from '@/features/academic/types';
import { mapPraktikanFirestoreError } from '@/features/praktikan/services/firestore-helpers';
import { db } from '@/lib/firebase';
import { formatSessionTimeRange } from '@/utils/session-time';

export type LabActivitySessionStatus = SessionStatus | 'jadwal_rutin';

export interface LabActivityItem {
  id: string;
  source: 'session' | 'schedule';
  labId: string;
  labName: string;
  sessionId: string | null;
  scheduleId: string | null;
  classId: string | null;
  practicumName: string;
  className: string;
  classCode: string | null;
  moduleTitle: string | null;
  scheduleTime: string;
  status: LabActivitySessionStatus;
  statusLabel: string;
  sessionNote: string;
  minutesUntilStart: number | null;
}

export interface LabRealtimeActivitiesSummary {
  ongoingActivity: LabActivityItem | null;
  nextActivity: LabActivityItem | null;
  ongoingActivities: LabActivityItem[];
  upcomingActivities: LabActivityItem[];
}

/** Data mentah satu ruangan: kelas yang memakainya, sesinya, dan nama mata kuliah. */
export interface LabActivitiesSnapshotData {
  classes: PracticumClass[];
  sessions: Session[];
  mataKuliahById: Map<string, MataKuliah>;
}

export interface ParsedScheduleTimeSlot {
  dayOfWeek: number | null;
  dayLabel: string | null;
  startMinutes: number | null;
  endMinutes: number | null;
  isParseable: boolean;
}

const INDONESIAN_DAY_NAMES = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const;

const DAY_INDEX_BY_TOKEN: Record<string, number> = {
  minggu: 0,
  ahad: 0,
  senin: 1,
  selasa: 2,
  rabu: 3,
  kamis: 4,
  jumat: 5,
  "jum'at": 5,
  'jum’at': 5,
  sabtu: 6,
};

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const MINUTES_PER_DAY = 24 * 60;
const MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY;

const DAY_REGEX = /\b(minggu|ahad|senin|selasa|rabu|kamis|jum['’]?at|sabtu)\b/i;
const TIME_RANGE_REGEX =
  /(\d{1,2})\s*[:.]\s*(\d{2})\s*(?:[-–—]|s\.?d\.?)\s*(\d{1,2})\s*[:.]\s*(\d{2})/i;
const SINGLE_TIME_REGEX = /(\d{1,2})\s*[:.]\s*(\d{2})/;

function padTwo(value: number): string {
  return String(value).padStart(2, '0');
}

function formatMinutesAsClock(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${padTwo(hours)}:${padTwo(minutes)}`;
}

function toValidMinutes(hoursText: string, minutesText: string): number | null {
  const hours = Number.parseInt(hoursText, 10);
  const minutes = Number.parseInt(minutesText, 10);

  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }

  return hours * 60 + minutes;
}

/**
 * Mengurai string waktu pelaksanaan mingguan (mis. `"Senin, 08.00 - 10.00 WIB"`)
 * secara deterministik tanpa bergantung pada parser `Date` bawaan yang tidak konsisten.
 */
export function parseScheduleTimeSlot(
  scheduleTime: string | undefined | null,
): ParsedScheduleTimeSlot {
  const trimmed = scheduleTime?.trim() ?? '';
  if (!trimmed) {
    return {
      dayOfWeek: null,
      dayLabel: null,
      startMinutes: null,
      endMinutes: null,
      isParseable: false,
    };
  }

  const dayMatch = trimmed.match(DAY_REGEX);
  const normalizedDayToken = dayMatch?.[1]?.toLowerCase() ?? '';
  const dayOfWeek =
    normalizedDayToken && normalizedDayToken in DAY_INDEX_BY_TOKEN
      ? DAY_INDEX_BY_TOKEN[normalizedDayToken]
      : null;
  const dayLabel =
    dayOfWeek !== null ? INDONESIAN_DAY_NAMES[dayOfWeek] : null;

  let startMinutes: number | null = null;
  let endMinutes: number | null = null;

  const rangeMatch = trimmed.match(TIME_RANGE_REGEX);
  if (rangeMatch) {
    const parsedStart = toValidMinutes(rangeMatch[1], rangeMatch[2]);
    const parsedEnd = toValidMinutes(rangeMatch[3], rangeMatch[4]);
    startMinutes = parsedStart;
    endMinutes =
      parsedStart !== null && parsedEnd !== null && parsedEnd > parsedStart
        ? parsedEnd
        : null;
  } else {
    const singleMatch = trimmed.match(SINGLE_TIME_REGEX);
    if (singleMatch) {
      startMinutes = toValidMinutes(singleMatch[1], singleMatch[2]);
    }
  }

  return {
    dayOfWeek,
    dayLabel,
    startMinutes,
    endMinutes,
    isParseable: dayOfWeek !== null && startMinutes !== null,
  };
}

/**
 * Menormalkan tampilan waktu pelaksanaan agar terbaca konsisten di UI (mis. `"Senin, 08:00 - 10:00 WIB"`),
 * namun tetap mempertahankan teks asli bila memakai format bebas.
 */
export function formatScheduleTimeDisplay(
  scheduleTime: string | undefined | null,
): string {
  const trimmed = scheduleTime?.trim() ?? '';
  if (!trimmed) return '-';

  const slot = parseScheduleTimeSlot(trimmed);
  if (!slot.isParseable || slot.dayLabel === null || slot.startMinutes === null) {
    return trimmed;
  }

  const startClock = formatMinutesAsClock(slot.startMinutes);
  const timePart =
    slot.endMinutes !== null
      ? `${startClock} - ${formatMinutesAsClock(slot.endMinutes)} WIB`
      : `${startClock} WIB`;

  return `${slot.dayLabel}, ${timePart}`;
}

/**
 * Mengubah status sesi ke label Bahasa Indonesia yang siap ditampilkan di UI.
 */
export function formatSessionStatusLabel(
  status: LabActivitySessionStatus,
): string {
  switch (status) {
    case 'dibuka':
      return 'Sedang Berlangsung';
    case 'dijadwalkan':
      return 'Dijadwalkan';
    case 'ditutup':
      return 'Selesai';
    case 'jadwal_rutin':
      return 'Terjadwal';
  }
}

/**
 * Menghitung selisih menit ke pelaksanaan terdekat dari waktu WIB (`UTC+7`) saat ini.
 * Mengembalikan `0` bila jadwal berada di hari yang sama dalam rentang jam pelaksanaan saat ini.
 */
export function computeMinutesUntilNextSlot(
  slot: ParsedScheduleTimeSlot,
  referenceDate: Date = new Date(),
): number | null {
  if (!slot.isParseable || slot.dayOfWeek === null || slot.startMinutes === null) {
    return null;
  }

  const wibNow = new Date(referenceDate.getTime() + WIB_OFFSET_MS);
  const nowDay = wibNow.getUTCDay();
  const nowMinutes = wibNow.getUTCHours() * 60 + wibNow.getUTCMinutes();

  const dayDiff = (slot.dayOfWeek - nowDay + 7) % 7;
  const rawDelta = dayDiff * MINUTES_PER_DAY + (slot.startMinutes - nowMinutes);

  if (rawDelta >= 0) {
    return rawDelta;
  }

  // Hari yang sama dan jam mulai sudah lewat: bila masih di dalam rentang selesai,
  // anggap sedang masuk jendela pelaksanaan saat ini (`0` menit lagi).
  if (
    dayDiff === 0 &&
    slot.endMinutes !== null &&
    nowMinutes < slot.endMinutes
  ) {
    return 0;
  }

  return rawDelta + MINUTES_PER_WEEK;
}

function compareTimestampDesc(a: Date | null, b: Date | null): number {
  return (b?.getTime() ?? 0) - (a?.getTime() ?? 0);
}

/**
 * Aktivitas satu ruangan: sesi berlangsung, sesi dijadwalkan berikutnya, dan jadwal
 * rutin kelas yang belum punya sesi dijadwalkan.
 */
export function computeLabRealtimeActivities(
  data: LabActivitiesSnapshotData,
  labId: string,
  referenceDate: Date = new Date(),
  labName?: string,
): LabRealtimeActivitiesSummary {
  const resolvedLabName = labName?.trim() || labId;
  const classById = new Map(data.classes.map((item) => [item.id, item]));
  const now = referenceDate.getTime();

  const describe = (classId: string) => {
    const kelas = classById.get(classId);
    const mk = kelas ? data.mataKuliahById.get(kelas.mataKuliahId) : undefined;
    return {
      kelas,
      practicumName: kelas ? classDisplayName(mk, kelas) : 'Praktikum',
      className: kelas?.kelas ?? '',
      classCode: kelas?.kode ?? null,
    };
  };

  const ongoing: { item: LabActivityItem; openedAt: Date | null }[] = [];
  const upcoming: LabActivityItem[] = [];
  const classesWithUpcomingSession = new Set<string>();

  for (const session of data.sessions) {
    if (session.status === 'ditutup') continue;
    const info = describe(session.classId);
    const start = session.waktuMulai?.getTime() ?? null;
    const item: LabActivityItem = {
      id: `session:${session.id}`,
      source: 'session',
      labId,
      labName: resolvedLabName,
      sessionId: session.id,
      scheduleId: null,
      classId: session.classId || null,
      practicumName: info.practicumName,
      className: info.className,
      classCode: info.classCode,
      moduleTitle: meetingTitle(session),
      scheduleTime: session.waktuMulai
        ? formatSessionTimeRange(session.waktuMulai, session.waktuSelesai)
        : jadwalLabel(info.kelas?.jadwal ?? null),
      status: session.status,
      statusLabel: formatSessionStatusLabel(session.status),
      sessionNote: session.catatan,
      minutesUntilStart: start === null ? null : Math.max(0, Math.round((start - now) / 60_000)),
    };
    if (session.status === 'dibuka') {
      ongoing.push({ item, openedAt: session.openedAt });
    } else if (start === null || (session.waktuSelesai?.getTime() ?? start) >= now) {
      // Sesi dijadwalkan yang sudah lewat tidak ditampilkan sebagai "berikutnya".
      upcoming.push(item);
      classesWithUpcomingSession.add(session.classId);
    }
  }

  // Jadwal rutin kelas di ruangan ini yang belum punya sesi dijadwalkan.
  for (const kelas of data.classes) {
    if (!kelas.jadwal || classesWithUpcomingSession.has(kelas.id)) continue;
    const info = describe(kelas.id);
    const label = jadwalLabel(kelas.jadwal);
    upcoming.push({
      id: `schedule:${kelas.id}`,
      source: 'schedule',
      labId,
      labName: resolvedLabName,
      sessionId: null,
      scheduleId: null,
      classId: kelas.id,
      practicumName: info.practicumName,
      className: info.className,
      classCode: info.classCode,
      moduleTitle: null,
      scheduleTime: label,
      status: 'jadwal_rutin',
      statusLabel: formatSessionStatusLabel('jadwal_rutin'),
      sessionNote: '',
      minutesUntilStart: computeMinutesUntilNextSlot(parseScheduleTimeSlot(label), referenceDate),
    });
  }

  ongoing.sort(
    (a, b) => compareTimestampDesc(a.openedAt, b.openedAt) || a.item.practicumName.localeCompare(b.item.practicumName, 'id'),
  );
  upcoming.sort((a, b) => {
    const diff = (a.minutesUntilStart ?? Number.POSITIVE_INFINITY) - (b.minutesUntilStart ?? Number.POSITIVE_INFINITY);
    if (diff !== 0) return diff;
    if (a.source !== b.source) return a.source === 'session' ? -1 : 1;
    return a.practicumName.localeCompare(b.practicumName, 'id');
  });

  const ongoingActivities = ongoing.map((entry) => entry.item);
  return {
    ongoingActivity: ongoingActivities[0] ?? null,
    nextActivity: upcoming[0] ?? null,
    ongoingActivities,
    upcomingActivities: upcoming,
  };
}

/** Subscribe real-time ke kelas & sesi yang memakai ruangan `labId`, plus nama mata kuliah. */
export function subscribeLabActivitiesSnapshot(
  labId: string,
  onData: (data: LabActivitiesSnapshotData) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  if (typeof labId !== 'string' || labId.trim().length === 0) {
    throw new Error(`ID laboratorium tidak valid: "${String(labId)}".`);
  }

  let active = true;
  let failed = false;
  let classes: PracticumClass[] | null = null;
  let sessions: Session[] | null = null;
  let mataKuliahById: Map<string, MataKuliah> | null = null;

  const emit = () => {
    if (!active || failed || !classes || !sessions || !mataKuliahById) return;
    onData({ classes, sessions, mataKuliahById });
  };
  const fail = (error: unknown) => {
    if (!active || failed) return;
    failed = true;
    cleanup();
    onError(mapPraktikanFirestoreError(error));
  };

  const unsubs: Unsubscribe[] = [
    onSnapshot(
      query(collection(db, COLLECTIONS.classes), where('labId', '==', labId)),
      (snapshot) => {
        classes = snapshot.docs.map((item) => mapClass(item.id, item.data()));
        emit();
      },
      fail,
    ),
    onSnapshot(
      query(collection(db, COLLECTIONS.sessions), where('labId', '==', labId)),
      (snapshot) => {
        sessions = snapshot.docs.map((item) => mapSession(item.id, item.data()));
        emit();
      },
      fail,
    ),
    subscribeMataKuliah((list) => {
      mataKuliahById = new Map(list.map((item) => [item.kode, item]));
      emit();
    }, fail),
  ];

  function cleanup() {
    active = false;
    unsubs.forEach((unsubscribe) => unsubscribe());
  }

  return cleanup;
}
