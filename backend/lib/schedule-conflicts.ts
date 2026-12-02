import { FieldPath, type Firestore } from 'firebase-admin/firestore';

const IN_LIMIT = 30;
const TIME_ZONE = 'Asia/Jakarta';

type DateLike = Date | { toDate?: () => Date } | string | null | undefined;

export interface CandidateSession {
  classId: string;
  sessionId?: string;
  /** Ruangan sesi; bila kosong diambil dari sesi tersimpan atau ruangan kelas. */
  labId?: string;
  waktuMulai: Date;
  waktuSelesai: Date;
}

export interface SessionScheduleConflict {
  classId: string;
  classCode: string;
  classLabel: string;
  source: 'session' | 'fixed_schedule';
  sessionId: string | null;
  pertemuanKe: number | null;
  waktuMulai: Date;
  waktuSelesai: Date;
}

interface JadwalRecord {
  hari: number;
  jamMulai: string;
  jamSelesai: string;
}

function chunks<T>(items: T[], size = IN_LIMIT): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
}

function asDate(value: DateLike): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'string') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    const parsed = (value as { toDate: () => Date }).toDate();
    return parsed instanceof Date && !Number.isNaN(parsed.getTime()) ? parsed : null;
  }
  return null;
}

function dateKeyWib(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function mondayOfWeek(dateKey: string): Date {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  const mondayOffset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - mondayOffset);
  return date;
}

function dateForJadwalInWeek(referenceDate: Date, hari: number): string {
  const monday = mondayOfWeek(dateKeyWib(referenceDate));
  monday.setUTCDate(monday.getUTCDate() + hari - 1);
  return monday.toISOString().slice(0, 10);
}

function makeWibDateTime(dateKey: string, clock: string): Date | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) return null;
  const result = new Date(`${dateKey}T${clock}:00+07:00`);
  return Number.isNaN(result.getTime()) ? null : result;
}

function intervalsOverlap(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart.getTime() < bEnd.getTime() && bStart.getTime() < aEnd.getTime();
}

function readJadwal(value: unknown): JadwalRecord | null {
  if (!value || typeof value !== 'object') return null;
  const jadwal = value as Record<string, unknown>;
  const hari = jadwal.hari;
  const jamMulai = jadwal.jamMulai;
  const jamSelesai = jadwal.jamSelesai;
  if (
    typeof hari !== 'number' || !Number.isInteger(hari) || hari < 1 || hari > 7 ||
    typeof jamMulai !== 'string' || typeof jamSelesai !== 'string' ||
    !makeWibDateTime('2026-01-05', jamMulai) || !makeWibDateTime('2026-01-05', jamSelesai) ||
    jamSelesai <= jamMulai
  ) return null;
  return { hari, jamMulai, jamSelesai };
}

function sessionOccurrenceKey(
  sessionData: Record<string, unknown>,
  start: Date,
  jadwal: JadwalRecord | null,
): string {
  const explicit = asDate(sessionData.occurrenceDate as DateLike);
  if (explicit) return dateKeyWib(explicit);
  // Backward compatibility: for older sessions, infer the replaced weekly occurrence
  // from the session's actual week and the class's fixed weekday.
  return jadwal ? dateForJadwalInWeek(start, jadwal.hari) : dateKeyWib(start);
}

function classLabel(data: Record<string, unknown>, classId: string): string {
  const kode = typeof data.kode === 'string' && data.kode.trim() ? data.kode.trim() : classId;
  const kelas = typeof data.kelas === 'string' && data.kelas.trim() ? data.kelas.trim() : '';
  return kelas ? `${kode} (${kelas})` : kode;
}

/**
 * Checks all sessions in a class against other classes followed by at least one of
 * the same active Practikans. Missing sessions in the target class's weekly slot
 * fall back to the class's fixed schedule. A moved session with occurrenceDate
 * replaces that fixed slot for its original week.
 */
export async function findPraktikanSessionScheduleConflict(
  firestore: Firestore,
  candidates: readonly CandidateSession[],
): Promise<SessionScheduleConflict | null> {
  if (candidates.length === 0) return null;

  const candidateClassIds = [...new Set(candidates.map((candidate) => candidate.classId))];
  if (candidateClassIds.length !== 1) throw new Error('Validasi sesi hanya dapat memproses satu kelas dalam satu permintaan.');
  const candidateClassId = candidateClassIds[0];

  // Filter status/peran di memori agar query tidak memerlukan composite index baru.
  const candidateMembersSnapshot = await firestore.collection('classMembers')
    .where('classId', '==', candidateClassId)
    .get();
  const candidateUserIds = [...new Set(candidateMembersSnapshot.docs
    .filter((item) => item.get('aktif') === true && item.get('peran') === 'praktikan')
    .map((item) => item.get('userId'))
    .filter((value): value is string => typeof value === 'string' && value.length > 0))];
  if (candidateUserIds.length === 0) return null;

  const membershipSnapshots = await Promise.all(chunks(candidateUserIds).map((group) =>
    firestore.collection('classMembers').where('userId', 'in', group).get(),
  ));
  const membershipsByClass = new Map<string, Set<string>>();
  for (const snapshot of membershipSnapshots) {
    for (const member of snapshot.docs) {
      const data = member.data();
      if (data.aktif !== true || data.peran !== 'praktikan') continue;
      if (typeof data.classId !== 'string' || typeof data.userId !== 'string') continue;
      const users = membershipsByClass.get(data.classId) ?? new Set<string>();
      users.add(data.userId);
      membershipsByClass.set(data.classId, users);
    }
  }

  const relevantClassIds = [...membershipsByClass.keys()];
  const classSnapshots = await Promise.all(chunks(relevantClassIds).map((group) =>
    firestore.collection('classes').where(FieldPath.documentId(), 'in', group).get(),
  ));
  const classesById = new Map<string, Record<string, unknown>>();
  for (const snapshot of classSnapshots) {
    for (const item of snapshot.docs) classesById.set(item.id, item.data());
  }

  const sessionSnapshots = await Promise.all(chunks(relevantClassIds).map((group) =>
    firestore.collection('sessions').where('classId', 'in', group).get(),
  ));
  const sessionsByClass = new Map<string, { id: string; data: Record<string, unknown>; start: Date; end: Date }[]>();
  for (const snapshot of sessionSnapshots) {
    for (const item of snapshot.docs) {
      const data = item.data();
      const start = asDate(data.waktuMulai as DateLike);
      const end = asDate(data.waktuSelesai as DateLike);
      if (!start || !end || end <= start || typeof data.classId !== 'string') continue;
      const list = sessionsByClass.get(data.classId) ?? [];
      list.push({ id: item.id, data, start, end });
      sessionsByClass.set(data.classId, list);
    }
  }

  for (const candidate of candidates) {
    if (!(candidate.waktuMulai instanceof Date) || !(candidate.waktuSelesai instanceof Date) || candidate.waktuSelesai <= candidate.waktuMulai) {
      throw new Error('Rentang waktu sesi tidak valid.');
    }

    const candidateWeekReference = candidate.waktuMulai;
    for (const [otherClassId, sharedUsers] of membershipsByClass) {
      if (sharedUsers.size === 0) continue;
      const classData = classesById.get(otherClassId);
      if (!classData) continue;
      const otherSessions = sessionsByClass.get(otherClassId) ?? [];

      // Actual session times are authoritative, including sessions moved to another day.
      for (const otherSession of otherSessions) {
        if (otherSession.id === candidate.sessionId) continue;
        if (intervalsOverlap(candidate.waktuMulai, candidate.waktuSelesai, otherSession.start, otherSession.end)) {
          return {
            classId: otherClassId,
            classCode: typeof classData.kode === 'string' ? classData.kode : otherClassId,
            classLabel: classLabel(classData, otherClassId),
            source: 'session',
            sessionId: otherSession.id,
            pertemuanKe: typeof otherSession.data.pertemuanKe === 'number' ? otherSession.data.pertemuanKe : null,
            waktuMulai: otherSession.start,
            waktuSelesai: otherSession.end,
          };
        }
      }

      // The current class's own fixed schedule is only a default, never a second event.
      if (otherClassId === candidate.classId) continue;

      const candidateClassData = classesById.get(candidateClassId);
      const candidatePeriod = typeof candidateClassData?.periode === 'string' ? candidateClassData.periode : '';
      const otherPeriod = typeof classData.periode === 'string' ? classData.periode : '';
      // Jadwal reguler hanya dibandingkan dalam periode akademik yang sama.
      // Sesi aktual tetap diperiksa di atas, termasuk jika timestamp-nya benar-benar beririsan.
      if (candidatePeriod && otherPeriod !== candidatePeriod) continue;

      const jadwal = readJadwal(classData.jadwal);
      if (!jadwal) continue;
      const expectedOccurrence = dateForJadwalInWeek(candidateWeekReference, jadwal.hari);
      const hasSessionForOccurrence = otherSessions.some((session) =>
        sessionOccurrenceKey(session.data, session.start, jadwal) === expectedOccurrence,
      );
      if (hasSessionForOccurrence) continue;

      const fixedStart = makeWibDateTime(expectedOccurrence, jadwal.jamMulai);
      const fixedEnd = makeWibDateTime(expectedOccurrence, jadwal.jamSelesai);
      if (fixedStart && fixedEnd && intervalsOverlap(candidate.waktuMulai, candidate.waktuSelesai, fixedStart, fixedEnd)) {
        return {
          classId: otherClassId,
          classCode: typeof classData.kode === 'string' ? classData.kode : otherClassId,
          classLabel: classLabel(classData, otherClassId),
          source: 'fixed_schedule',
          sessionId: null,
          pertemuanKe: null,
          waktuMulai: fixedStart,
          waktuSelesai: fixedEnd,
        };
      }
    }
  }
  return null;
}

export interface LabScheduleConflict {
  labId: string;
  labName: string;
  classId: string;
  classLabel: string;
  source: 'session' | 'fixed_schedule';
  sessionId: string | null;
  pertemuanKe: number | null;
  waktuMulai: Date;
  waktuSelesai: Date;
}

/**
 * Satu ruangan tidak boleh dipakai dua sesi pada jam yang beririsan. Dibandingkan dengan:
 * - semua sesi lain di ruangan yang sama (kelas mana pun);
 * - jadwal reguler kelas lain di ruangan itu (periode sama) pada minggu kandidat, kecuali
 *   kelas tersebut sudah punya sesi untuk minggu itu (sesi aktual yang berlaku).
 */
export async function findLabScheduleConflict(
  firestore: Firestore,
  candidates: readonly CandidateSession[],
): Promise<LabScheduleConflict | null> {
  if (candidates.length === 0) return null;
  const candidateClassId = candidates[0].classId;
  const candidateClassSnap = await firestore.collection('classes').doc(candidateClassId).get();
  const candidateClass = candidateClassSnap.data() ?? {};
  const candidatePeriod = typeof candidateClass.periode === 'string' ? candidateClass.periode : '';

  // Ruangan tiap kandidat: dari permintaan, lalu sesi tersimpan, lalu ruangan kelas.
  const storedSessions = await Promise.all(
    candidates.map((candidate) =>
      candidate.labId || !candidate.sessionId
        ? Promise.resolve(null)
        : firestore.collection('sessions').doc(candidate.sessionId).get(),
    ),
  );
  const labOf = candidates.map((candidate, index) => {
    const stored = storedSessions[index]?.get('labId');
    const fromClass = candidateClass.labId;
    return candidate.labId || (typeof stored === 'string' ? stored : '') || (typeof fromClass === 'string' ? fromClass : '');
  });

  const labIds = [...new Set(labOf.filter(Boolean))];
  const ownSessionIds = new Set(candidates.map((candidate) => candidate.sessionId).filter(Boolean));

  for (const labId of labIds) {
    const [labSnap, labSessions, labClasses] = await Promise.all([
      firestore.collection('laboratories').doc(labId).get(),
      firestore.collection('sessions').where('labId', '==', labId).get(),
      firestore.collection('classes').where('labId', '==', labId).get(),
    ]);
    const labName = typeof labSnap.get('nama') === 'string' ? (labSnap.get('nama') as string) : labId;
    const classesById = new Map(labClasses.docs.map((item) => [item.id, item.data()]));

    const sessions = labSessions.docs.flatMap((item) => {
      const data = item.data();
      const start = asDate(data.waktuMulai as DateLike);
      const end = asDate(data.waktuSelesai as DateLike);
      return start && end && end > start ? [{ id: item.id, data, start, end }] : [];
    });

    for (let index = 0; index < candidates.length; index += 1) {
      if (labOf[index] !== labId) continue;
      const candidate = candidates[index];

      for (const other of sessions) {
        if (other.id === candidate.sessionId || ownSessionIds.has(other.id)) continue;
        if (!intervalsOverlap(candidate.waktuMulai, candidate.waktuSelesai, other.start, other.end)) continue;
        const otherClassId = typeof other.data.classId === 'string' ? other.data.classId : '';
        const otherClass = classesById.get(otherClassId) ?? (await firestore.collection('classes').doc(otherClassId).get()).data() ?? {};
        return {
          labId,
          labName,
          classId: otherClassId,
          classLabel: classLabel(otherClass, otherClassId),
          source: 'session',
          sessionId: other.id,
          pertemuanKe: typeof other.data.pertemuanKe === 'number' ? other.data.pertemuanKe : null,
          waktuMulai: other.start,
          waktuSelesai: other.end,
        };
      }

      for (const [otherClassId, classData] of classesById) {
        if (otherClassId === candidate.classId) continue;
        const otherPeriod = typeof classData.periode === 'string' ? classData.periode : '';
        if (candidatePeriod && otherPeriod !== candidatePeriod) continue;
        const jadwal = readJadwal(classData.jadwal);
        if (!jadwal) continue;
        const occurrence = dateForJadwalInWeek(candidate.waktuMulai, jadwal.hari);
        // Kelas yang sudah punya sesi untuk minggu itu diwakili sesi aktualnya (dicek di atas).
        const hasSession = sessions.some(
          (session) => session.data.classId === otherClassId && sessionOccurrenceKey(session.data, session.start, jadwal) === occurrence,
        );
        if (hasSession) continue;
        const fixedStart = makeWibDateTime(occurrence, jadwal.jamMulai);
        const fixedEnd = makeWibDateTime(occurrence, jadwal.jamSelesai);
        if (fixedStart && fixedEnd && intervalsOverlap(candidate.waktuMulai, candidate.waktuSelesai, fixedStart, fixedEnd)) {
          return {
            labId,
            labName,
            classId: otherClassId,
            classLabel: classLabel(classData, otherClassId),
            source: 'fixed_schedule',
            sessionId: null,
            pertemuanKe: null,
            waktuMulai: fixedStart,
            waktuSelesai: fixedEnd,
          };
        }
      }
    }
  }
  return null;
}
