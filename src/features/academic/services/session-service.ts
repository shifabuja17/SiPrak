import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';

import { setQrTokenInTransaction } from '@/features/attendance-qr/qr-token';
import { db } from '@/lib/firebase';

import { AUTO_CLOSED_BY, isSessionOverdue, occurrenceDateInSameWeek, sessionOpenBlockReason } from '../session-timing';
import { classDisplayName, mapClass, mapMataKuliah, mapRoom, mapSession, meetingTitle, sessionId as buildSessionId } from '../mappers';
import { COLLECTIONS, type Jadwal, type Session } from '../types';
import { chunk } from './class-service';
import { assertNoPraktikanSessionConflict } from './session-schedule-validation';

const byTime = (a: Session, b: Session) =>
  (a.waktuMulai?.getTime() ?? 0) - (b.waktuMulai?.getTime() ?? 0) || a.pertemuanKe - b.pertemuanKe;

// ==========================================
// BACA
// ==========================================

/** Sesi dari banyak kelas (Asprak/Praktikan), di-chunk per 30 kelas. */
export function subscribeSessionsByClassIds(
  classIds: string[],
  onData: (sessions: Session[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const unique = [...new Set(classIds.filter(Boolean))];
  if (unique.length === 0) {
    onData([]);
    return () => {};
  }
  const groups = chunk(unique);
  const parts = new Map<number, Session[]>();
  const unsubscribers = groups.map((group, index) =>
    onSnapshot(
      query(collection(db, COLLECTIONS.sessions), where('classId', 'in', group)),
      (snapshot) => {
        parts.set(index, snapshot.docs.map((item) => mapSession(item.id, item.data())));
        if (parts.size === groups.length) onData([...parts.values()].flat().sort(byTime));
      },
      onError,
    ),
  );
  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

/** Semua sesi (Aslab). */
export function subscribeAllSessions(onData: (sessions: Session[]) => void, onError: (error: Error) => void): Unsubscribe {
  return onSnapshot(
    collection(db, COLLECTIONS.sessions),
    (snapshot) => onData(snapshot.docs.map((item) => mapSession(item.id, item.data())).sort(byTime)),
    onError,
  );
}

export function subscribeSession(
  id: string,
  onData: (session: Session | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, COLLECTIONS.sessions, id),
    (snapshot) => onData(snapshot.exists() ? mapSession(snapshot.id, snapshot.data()) : null),
    onError,
  );
}

export async function getSession(id: string): Promise<Session | null> {
  const snapshot = await getDoc(doc(db, COLLECTIONS.sessions, id));
  return snapshot.exists() ? mapSession(snapshot.id, snapshot.data()) : null;
}

// ==========================================
// TULIS
// ==========================================

export interface SessionInput {
  classId: string;
  pertemuanKe: number;
  materi: string;
  waktuMulai: Date;
  waktuSelesai: Date;
  catatan?: string;
  /** Ruangan khusus pertemuan ini; bawaan = ruangan kelas. */
  labId?: string;
  /** Tanggal jadwal reguler yang digantikan bila sesi dipindahkan Asprak. */
  occurrenceDate?: Date | null;
}

function startOfLocalDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

function validateInput(input: SessionInput): SessionInput {
  if (!input.classId.trim()) throw new Error('Pilih kelas.');
  if (!Number.isInteger(input.pertemuanKe) || input.pertemuanKe < 1 || input.pertemuanKe > 99) {
    throw new Error('Nomor pertemuan harus 1–99.');
  }
  if (!input.materi.trim()) throw new Error('Materi pertemuan wajib diisi.');
  if (Number.isNaN(input.waktuMulai.getTime()) || Number.isNaN(input.waktuSelesai.getTime())) {
    throw new Error('Tanggal dan jam sesi wajib diisi.');
  }
  if (input.waktuSelesai <= input.waktuMulai) throw new Error('Jam selesai harus setelah jam mulai.');
  return { ...input, classId: input.classId.trim(), materi: input.materi.trim(), catatan: input.catatan?.trim() ?? '' };
}

/** Membuat satu pertemuan; ID `{classId}_P{nn}` mencegah nomor pertemuan ganda. */
export async function createSession(input: SessionInput, createdBy: string): Promise<string> {
  const valid = validateInput(input);
  const id = buildSessionId(valid.classId, valid.pertemuanKe);
  const classRef = doc(db, COLLECTIONS.classes, valid.classId);
  const sessionRef = doc(db, COLLECTIONS.sessions, id);
  const classBefore = await getDoc(classRef);
  if (!classBefore.exists()) throw new Error('Kelas tidak ditemukan.');
  const classData = mapClass(classBefore.id, classBefore.data());
  const occurrenceDate = valid.occurrenceDate
    ? startOfLocalDay(valid.occurrenceDate)
    : classData.jadwal
      ? occurrenceDateInSameWeek(valid.waktuMulai, classData.jadwal)
      : startOfLocalDay(valid.waktuMulai);

  await assertNoPraktikanSessionConflict([
    {
      classId: valid.classId,
      sessionId: id,
      labId: valid.labId?.trim() || classData.labId,
      waktuMulai: valid.waktuMulai,
      waktuSelesai: valid.waktuSelesai,
    },
  ]);

  await runTransaction(db, async (tx) => {
    const [classSnap, sessionSnap] = await Promise.all([tx.get(classRef), tx.get(sessionRef)]);
    if (!classSnap.exists()) throw new Error('Kelas tidak ditemukan.');
    if (sessionSnap.exists()) throw new Error(`Pertemuan ${valid.pertemuanKe} sudah ada di kelas ini.`);
    const kelas = mapClass(classSnap.id, classSnap.data());
    tx.set(sessionRef, {
      classId: valid.classId,
      labId: valid.labId?.trim() || kelas.labId,
      pertemuanKe: valid.pertemuanKe,
      materi: valid.materi,
      waktuMulai: valid.waktuMulai,
      waktuSelesai: valid.waktuSelesai,
      occurrenceDate,
      status: 'dijadwalkan',
      catatan: valid.catatan,
      hasAttendance: false,
      createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  return id;
}

/** Menyusun tanggal sesi mingguan dari jadwal kelas, mulai minggu `startDate`. */
export function planWeeklyDates(jadwal: Jadwal, startDate: Date, count: number): { mulai: Date; selesai: Date }[] {
  const [hMulai, mMulai] = jadwal.jamMulai.split(':').map(Number);
  const [hSelesai, mSelesai] = jadwal.jamSelesai.split(':').map(Number);
  const first = new Date(startDate);
  first.setHours(0, 0, 0, 0);
  // getDay: 0 = Minggu; jadwal.hari: 1 = Senin ... 7 = Minggu.
  const target = jadwal.hari % 7;
  first.setDate(first.getDate() + ((target - first.getDay() + 7) % 7));

  return Array.from({ length: count }, (_, index) => {
    const day = new Date(first);
    day.setDate(first.getDate() + index * 7);
    const mulai = new Date(day);
    mulai.setHours(hMulai, mMulai, 0, 0);
    const selesai = new Date(day);
    selesai.setHours(hSelesai, mSelesai, 0, 0);
    return { mulai, selesai };
  });
}

/**
 * Membuat banyak pertemuan sekaligus berdasarkan jadwal tetap kelas.
 * Pertemuan yang nomornya sudah ada dilewati.
 */
export async function generateSessionsFromSchedule(
  classId: string,
  options: { startDate: Date; firstPertemuan: number; materi: string[] },
  createdBy: string,
): Promise<{ created: string[]; skipped: number[] }> {
  const classSnap = await getDoc(doc(db, COLLECTIONS.classes, classId));
  if (!classSnap.exists()) throw new Error('Kelas tidak ditemukan.');
  const kelas = mapClass(classSnap.id, classSnap.data());
  if (!kelas.jadwal) throw new Error('Kelas belum punya jadwal tetap.');
  const materi = options.materi.map((item) => item.trim()).filter(Boolean);
  if (materi.length === 0) throw new Error('Isi minimal satu materi pertemuan.');
  if (options.firstPertemuan + materi.length - 1 > 99) throw new Error('Nomor pertemuan melewati 99.');

  const dates = planWeeklyDates(kelas.jadwal, options.startDate, materi.length);
  const ids = materi.map((_, index) => buildSessionId(classId, options.firstPertemuan + index));
  const existing = await Promise.all(ids.map((id) => getDoc(doc(db, COLLECTIONS.sessions, id))));
  const candidates = ids.flatMap((id, index) =>
    existing[index].exists()
      ? []
      : [{
          classId,
          sessionId: id,
          labId: kelas.labId,
          waktuMulai: dates[index].mulai,
          waktuSelesai: dates[index].selesai,
        }],
  );
  await assertNoPraktikanSessionConflict(candidates);

  const batch = writeBatch(db);
  const created: string[] = [];
  const skipped: number[] = [];
  ids.forEach((id, index) => {
    const pertemuanKe = options.firstPertemuan + index;
    if (existing[index].exists()) {
      skipped.push(pertemuanKe);
      return;
    }
    batch.set(doc(db, COLLECTIONS.sessions, id), {
      classId,
      labId: kelas.labId,
      pertemuanKe,
      materi: materi[index],
      waktuMulai: dates[index].mulai,
      waktuSelesai: dates[index].selesai,
      occurrenceDate: startOfLocalDay(dates[index].mulai),
      status: 'dijadwalkan',
      catatan: '',
      hasAttendance: false,
      createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    created.push(id);
  });
  if (created.length > 0) await batch.commit();
  return { created, skipped };
}

export interface SessionUpdateInput {
  materi: string;
  waktuMulai: Date;
  waktuSelesai: Date;
  catatan?: string;
  /** Pindah ruangan untuk pertemuan ini saja. */
  labId?: string;
}

/** Mengubah sesi yang belum dibuka. Mengembalikan data sebelum & sesudah untuk notifikasi. */
export async function updateSession(id: string, input: SessionUpdateInput): Promise<{ before: Session; after: Session }> {
  const ref = doc(db, COLLECTIONS.sessions, id);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Sesi tidak ditemukan.');
  const before = mapSession(snap.id, snap.data());
  if (before.status !== 'dijadwalkan') throw new Error('Hanya sesi yang belum dibuka yang dapat diedit.');

  const valid = validateInput({
    classId: before.classId,
    pertemuanKe: before.pertemuanKe || 1,
    materi: input.materi,
    waktuMulai: input.waktuMulai,
    waktuSelesai: input.waktuSelesai,
    catatan: input.catatan,
  });
  const labId = input.labId?.trim() || before.labId;
  const classSnap = await getDoc(doc(db, COLLECTIONS.classes, before.classId));
  if (!classSnap.exists()) throw new Error('Kelas sesi ini tidak ditemukan.');
  const kelas = mapClass(classSnap.id, classSnap.data());
  const occurrenceDate = before.occurrenceDate
    ?? (kelas.jadwal
      ? occurrenceDateInSameWeek(before.waktuMulai ?? valid.waktuMulai, kelas.jadwal)
      : startOfLocalDay(before.waktuMulai ?? valid.waktuMulai));

  await assertNoPraktikanSessionConflict([
    { classId: before.classId, sessionId: id, labId, waktuMulai: valid.waktuMulai, waktuSelesai: valid.waktuSelesai },
  ]);
  await updateDoc(ref, {
    materi: valid.materi,
    waktuMulai: valid.waktuMulai,
    waktuSelesai: valid.waktuSelesai,
    occurrenceDate,
    catatan: valid.catatan,
    labId,
    updatedAt: serverTimestamp(),
  });
  return {
    before,
    after: { ...before, materi: valid.materi, waktuMulai: valid.waktuMulai, waktuSelesai: valid.waktuSelesai, occurrenceDate, catatan: valid.catatan ?? '', labId },
  };
}

function isPermissionDenied(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === 'permission-denied' || code === 'firestore/permission-denied';
}

/**
 * Membuka sesi: kebijakan toleransi & denda mata kuliah dibekukan ke sesi,
 * token QR baru dibuat, dan pembuka dicatat. Hanya bisa antara jam mulai dan jam
 * selesai sesi (diperiksa juga oleh rules dengan jam server).
 */
export async function openSession(id: string, openedBy: string, catatan?: string): Promise<void> {
  const sessionRef = doc(db, COLLECTIONS.sessions, id);
  const sessionBeforeOpen = await getDoc(sessionRef);
  if (sessionBeforeOpen.exists()) {
    const session = mapSession(sessionBeforeOpen.id, sessionBeforeOpen.data());
    if (session.waktuMulai && session.waktuSelesai) {
      await assertNoPraktikanSessionConflict([
        { classId: session.classId, sessionId: id, labId: session.labId, waktuMulai: session.waktuMulai, waktuSelesai: session.waktuSelesai },
      ]);
    }
  }
  // Satu dokumen lock per UID membuat dua pembukaan dari perangkat berbeda
  // tetap terserialisasi oleh transaksi Firestore.
  const lockRef = doc(db, COLLECTIONS.assistantSessionLocks, openedBy);

  try {
    // Pemeriksaan awal ini juga menangkap sesi aktif yang dibuka sebelum fitur lock
    // diterapkan. Lock di dalam transaksi tetap menjadi pengaman utama untuk race condition.
    const previouslyOpened = await getDocs(
      query(collection(db, COLLECTIONS.sessions), where('openedBy', '==', openedBy)),
    );
    const legacyActiveSession = previouslyOpened.docs
      .map((item) => mapSession(item.id, item.data()))
      .find(
        (item) =>
          item.id !== id &&
          item.status === 'dibuka' &&
          (!item.waktuSelesai || item.waktuSelesai.getTime() > Date.now()),
      );

    if (legacyActiveSession) {
      throw new Error(
        `Masih ada sesi yang berstatus dibuka: Pertemuan ${legacyActiveSession.pertemuanKe} di kelas ${legacyActiveSession.classId}. Tutup sesi tersebut atau tunggu sampai sesi otomatis ditutup sebelum membuka sesi lain.`,
      );
    }

    await runTransaction(db, async (tx) => {
      const [sessionSnap, lockSnap] = await Promise.all([tx.get(sessionRef), tx.get(lockRef)]);
      if (!sessionSnap.exists()) throw new Error('Sesi tidak ditemukan.');
      const session = mapSession(sessionSnap.id, sessionSnap.data());
      if (session.status !== 'dijadwalkan') throw new Error('Hanya sesi yang belum dibuka yang dapat dimulai.');
      const blocked = sessionOpenBlockReason(session);
      if (blocked) throw new Error(blocked);

      // Jika lock masih menunjuk sesi lain yang aktif, Asprak harus menutupnya dulu.
      // Lock lama yang menunjuk sesi selesai/ditutup boleh dipakai kembali.
      if (lockSnap.exists()) {
        const previousSessionId = lockSnap.data().sessionId;
        if (typeof previousSessionId === 'string' && previousSessionId && previousSessionId !== id) {
          const previousSessionSnap = await tx.get(doc(db, COLLECTIONS.sessions, previousSessionId));
          if (previousSessionSnap.exists()) {
            const previousSession = mapSession(previousSessionSnap.id, previousSessionSnap.data());
            const stillInProgress =
              previousSession.status === 'dibuka' &&
              (!previousSession.waktuSelesai || previousSession.waktuSelesai.getTime() > Date.now());

            if (stillInProgress) {
              throw new Error(
                `Kamu masih membuka sesi Pertemuan ${previousSession.pertemuanKe} di kelas ${previousSession.classId}. Tutup sesi tersebut terlebih dahulu sebelum membuka sesi lain.`,
              );
            }
          }
        }
      }

      const classSnap = await tx.get(doc(db, COLLECTIONS.classes, session.classId));
      if (!classSnap.exists()) throw new Error('Kelas sesi ini tidak ditemukan.');
      const kelas = mapClass(classSnap.id, classSnap.data());
      const mkSnap = await tx.get(doc(db, COLLECTIONS.mataKuliah, kelas.mataKuliahId));
      const mk = mkSnap.exists() ? mapMataKuliah(mkSnap.id, mkSnap.data()) : null;
      if (mk?.gracePeriodMenit == null || mk.nominalDenda == null) {
        throw new Error('Aslab belum mengatur toleransi keterlambatan & denda untuk mata kuliah ini.');
      }

      tx.update(sessionRef, {
        status: 'dibuka',
        gracePeriodMenit: mk.gracePeriodMenit,
        nominalDenda: mk.nominalDenda,
        openedAt: serverTimestamp(),
        openedBy,
        ...(catatan !== undefined ? { catatan: catatan.trim() } : {}),
        updatedAt: serverTimestamp(),
      });
      tx.set(lockRef, {
        uid: openedBy,
        sessionId: id,
        classId: session.classId,
        waktuMulai: session.waktuMulai,
        waktuSelesai: session.waktuSelesai,
        updatedAt: serverTimestamp(),
      });
      setQrTokenInTransaction(tx, id);
    });
  } catch (error) {
    if (isPermissionDenied(error)) {
      throw new Error(
        'Sesi ditolak oleh aturan Firestore. Pastikan jadwal masih berlaku dan tidak ada sesi lain yang sedang kamu buka, lalu coba lagi.',
      );
    }
    throw error;
  }
}

/**
 * Menutup otomatis sesi yang masih dibuka setelah jam selesainya. Boleh dijalankan
 * Asprak, Aslab, maupun Praktikan kelas itu (rules hanya mengizinkan bila waktunya
 * memang sudah lewat). Mengembalikan false bila sesi sudah ditutup lebih dulu.
 */
export async function autoCloseSession(id: string): Promise<boolean> {
  const ref = doc(db, COLLECTIONS.sessions, id);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const session = mapSession(snap.id, snap.data());
    if (!isSessionOverdue(session)) return false;
    tx.update(ref, {
      status: 'ditutup',
      closedAt: serverTimestamp(),
      closedBy: AUTO_CLOSED_BY,
      updatedAt: serverTimestamp(),
    });
    return true;
  });
}

export async function closeSession(id: string, closedBy: string): Promise<void> {
  const ref = doc(db, COLLECTIONS.sessions, id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Sesi tidak ditemukan.');
    if (snap.data().status !== 'dibuka') throw new Error('Hanya sesi yang sedang berlangsung yang dapat ditutup.');
    tx.update(ref, { status: 'ditutup', closedAt: serverTimestamp(), closedBy, updatedAt: serverTimestamp() });
  });
}

/** Hanya sesi yang belum dibuka dan belum punya presensi yang bisa dihapus. */
export async function deleteSession(id: string): Promise<void> {
  const ref = doc(db, COLLECTIONS.sessions, id);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Sesi tidak ditemukan.');
  const data = snap.data();
  if (data.status !== 'dijadwalkan') throw new Error('Sesi yang sudah dibuka atau ditutup tidak dapat dihapus.');
  if (data.hasAttendance !== false) throw new Error('Penanda presensi sesi belum valid; periksa data presensinya dulu.');
  const attendance = await getDocs(query(collection(db, COLLECTIONS.sessions, id, 'attendance'), limit(1)));
  if (!attendance.empty) throw new Error('Sesi yang sudah memiliki presensi tidak dapat dihapus.');
  await deleteDoc(ref);
}

export interface SessionDescription {
  session: Session;
  /** "Sistem Operasi E2". */
  practicumName: string;
  kode: string;
  /** "Pertemuan 5: Thread". */
  meeting: string;
  roomName: string;
}

/** Nama kelas, pertemuan, dan ruangan sebuah sesi untuk pesan notifikasi / label. */
export async function describeSession(id: string): Promise<SessionDescription | null> {
  const session = await getSession(id);
  if (!session) return null;
  const [classSnap, roomSnap] = await Promise.all([
    session.classId ? getDoc(doc(db, COLLECTIONS.classes, session.classId)) : Promise.resolve(null),
    session.labId ? getDoc(doc(db, COLLECTIONS.rooms, session.labId)) : Promise.resolve(null),
  ]);
  const kelas = classSnap?.exists() ? mapClass(classSnap.id, classSnap.data()) : null;
  const mkSnap = kelas?.mataKuliahId ? await getDoc(doc(db, COLLECTIONS.mataKuliah, kelas.mataKuliahId)) : null;
  const mk = mkSnap?.exists() ? mapMataKuliah(mkSnap.id, mkSnap.data()) : undefined;
  return {
    session,
    practicumName: kelas ? classDisplayName(mk, kelas) : 'Praktikum',
    kode: kelas?.kode ?? '',
    meeting: meetingTitle(session),
    roomName: roomSnap?.exists() ? mapRoom(roomSnap.id, roomSnap.data()).nama : 'laboratorium',
  };
}
