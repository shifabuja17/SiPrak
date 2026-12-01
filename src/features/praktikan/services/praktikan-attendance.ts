import {
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  type DocumentData,
  type DocumentReference,
  type Unsubscribe,
} from 'firebase/firestore';
import { notifyFineCreated } from '@/features/notifications/services/notification-triggers';

import {
  mapPraktikanFirestoreError,
  readString,
  toDateOrNull,
} from '@/features/praktikan/services/firestore-helpers';

import { getRoomLocation, type RoomLocation } from '@/features/academic/services/catalog-service';

import type { DeviceCoordinates } from '@/features/location/types';

import {
  checkWithinRadius,
  formatDistance,
  isValidCoordinate,
  type RadiusCheckResult,
} from '@/features/location/utils/geo';

import { db } from '@/lib/firebase';
import type { SessionAttendanceDoc } from '@/features/praktikan/types';

// ==========================================
// TIPE DATA
// ==========================================

export interface SubmitPraktikanAttendanceInput {
  sessionId: string;
  uid: string;
  nama: string;
  location: DeviceCoordinates;
  /** Token dari QR presensi yang ditampilkan Asprak. */
  qrToken: string;
}

export interface SubmitPraktikanAttendanceResult {
  lab: RoomLocation;
  check: RadiusCheckResult;
}

function readNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

// ==========================================
// MAPPING DOKUMEN PRESENSI
// ==========================================

function mapAttendanceDoc(
  data: DocumentData,
): SessionAttendanceDoc {
  const uid = readString(data.uid);

  if (!uid) {
    throw new Error(
      'Dokumen presensi tidak memiliki field "uid" yang valid.',
    );
  }

  const nama = readString(data.nama);

  if (!nama) {
    throw new Error(
      'Dokumen presensi tidak memiliki field "nama" yang valid.',
    );
  }

  return {
    uid,
    nama,
    waktu: toDateOrNull(data.waktu),
    labId: readString(data.labId),
    latitude: readNumber(data.latitude),
    longitude: readNumber(data.longitude),
    jarak: readNumber(data.jarak),

    // Tambahan FR-17.
    isLate:
      typeof data.isLate === 'boolean'
        ? data.isLate
        : undefined,

    gracePeriodMenit: readNumber(data.gracePeriodMenit),

    // Koreksi presensi oleh Asprak (FR-16).
    status:
      data.status === 'hadir' || data.status === 'izin' || data.status === 'tidak_hadir'
        ? data.status
        : undefined,
    correctedAt: toDateOrNull(data.correctedAt),
    correctedBy: readString(data.correctedBy) ?? null,
  };
}

/** Presensi dianggap hadir kecuali dikoreksi Asprak menjadi tidak hadir. */
export function isAttendancePresent(
  attendance: SessionAttendanceDoc | null | undefined,
): attendance is SessionAttendanceDoc {
  return !!attendance && attendance.status !== 'tidak_hadir' && attendance.status !== 'izin';
}

// ==========================================
// VALIDASI STATUS SESI
// ==========================================

function validateSessionOpenForAttendance(
  status: unknown,
): void {
  if (status === 'dibuka') return;

  if (status === 'dijadwalkan') {
    throw new Error('Sesi belum dibuka oleh Asisten.');
  }

  if (status === 'ditutup') {
    throw new Error(
      'Sesi sudah ditutup. Presensi tidak dapat dilakukan.',
    );
  }

  throw new Error(
    `Status sesi tidak valid untuk presensi (${String(status)}).`,
  );
}

// ==========================================
// PENANGANAN ERROR FIRESTORE
// ==========================================

async function resolveAttendanceWriteError(
  error: unknown,
  sessionRef: DocumentReference<DocumentData>,
  attendanceRef: DocumentReference<DocumentData>,
): Promise<Error> {
  const code = (error as { code?: string })?.code;

  if (
    code !== 'permission-denied' &&
    code !== 'firestore/permission-denied'
  ) {
    return mapPraktikanFirestoreError(error);
  }

  // Memeriksa ulang sesi dan presensi jika terjadi kondisi balapan.
  try {
    const [latestSession, latestAttendance] = await Promise.all([
      getDoc(sessionRef),
      getDoc(attendanceRef),
    ]);

    if (latestAttendance.exists()) {
      return new Error(
        'Kamu sudah melakukan presensi pada sesi ini.',
      );
    }

    if (!latestSession.exists()) {
      return new Error('Sesi praktikum tidak ditemukan.');
    }

    const latestStatus = latestSession.data().status;
    const latestEnd = latestSession.data().waktuSelesai?.toDate?.() as Date | undefined;

    if (latestStatus === 'dibuka' && latestEnd && Date.now() >= latestEnd.getTime()) {
      return new Error(
        'Presensi gagal: jam sesi sudah berakhir, sesi ditutup otomatis.',
      );
    }

    if (latestStatus === 'ditutup') {
      return new Error(
        'Presensi gagal: sesi sudah ditutup oleh Asisten.',
      );
    }

    if (latestStatus === 'dijadwalkan') {
      return new Error(
        'Presensi gagal: sesi belum dibuka oleh Asisten.',
      );
    }

    return new Error(
      'Presensi ditolak oleh aturan keamanan. Pastikan QR yang dipindai masih berlaku (QR kedaluwarsa 10 menit setelah dibuat; minta asisten memperbarui QR), kamu berada di dalam radius lokasi sesi, dan sesi masih dibuka.',
    );
  } catch (checkError) {
    const checkCode = (checkError as { code?: string })?.code;

    if (
      checkCode &&
      checkCode !== 'permission-denied' &&
      checkCode !== 'firestore/permission-denied'
    ) {
      return mapPraktikanFirestoreError(checkError);
    }

    return new Error(
      'Presensi ditolak. Sesi mungkin sudah ditutup oleh Asisten atau presensi kamu sudah tercatat.',
    );
  }
}

// ==========================================
// REAL-TIME PRESENSI PRAKTIKAN
// ==========================================

/**
 * Subscribe real-time ke satu dokumen presensi:
 * sessions/{sessionId}/attendance/{uid}
 */
export function subscribeMyAttendance(
  sessionId: string,
  uid: string,
  onData: (attendance: SessionAttendanceDoc | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const trimmedSessionId = sessionId.trim();
  const trimmedUid = uid.trim();

  if (!trimmedSessionId) {
    throw new Error(
      'ID sesi wajib diisi untuk memantau presensi.',
    );
  }

  if (!trimmedUid) {
    throw new Error(
      'UID Praktikan wajib diisi untuk memantau presensi.',
    );
  }

  let active = true;

  const attendanceRef = doc(
    db,
    'sessions',
    trimmedSessionId,
    'attendance',
    trimmedUid,
  );

  const unsubscribe = onSnapshot(
    attendanceRef,
    (snap) => {
      if (!active) return;

      if (!snap.exists()) {
        onData(null);
        return;
      }

      try {
        onData(mapAttendanceDoc(snap.data()));
      } catch (err) {
        onError(mapPraktikanFirestoreError(err));
      }
    },
    (err) => {
      if (!active) return;
      onError(mapPraktikanFirestoreError(err));
    },
  );

  return () => {
    active = false;
    unsubscribe();
  };
}

// ==========================================
// REAL-TIME PRESENSI BEBERAPA SESI
// ==========================================

/**
 * Subscribe real-time ke sejumlah dokumen presensi
 * milik satu Praktikan.
 */
export function subscribeMyAttendanceMap(
  sessionIds: string[],
  uid: string,
  onData: (
    attendanceBySessionId: Record<
      string,
      SessionAttendanceDoc | null
    >,
  ) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const trimmedUid = uid.trim();

  if (!trimmedUid) {
    throw new Error(
      'UID Praktikan wajib diisi untuk memantau daftar presensi.',
    );
  }

  const uniqueSessionIds = Array.from(
    new Set(
      sessionIds.map((id) => id.trim()).filter(Boolean),
    ),
  );

  if (uniqueSessionIds.length === 0) {
    onData({});
    return () => {};
  }

  let active = true;
  let failed = false;

  const loadedIds = new Set<string>();

  const attendanceMap: Record<
    string,
    SessionAttendanceDoc | null
  > = {};

  const unsubscribes: Unsubscribe[] = [];

  const cleanupAll = () => {
    active = false;

    for (const unsub of unsubscribes) {
      unsub();
    }
  };

  for (const sessionId of uniqueSessionIds) {
    const unsub = subscribeMyAttendance(
      sessionId,
      trimmedUid,
      (docData) => {
        if (!active || failed) return;

        attendanceMap[sessionId] = docData;
        loadedIds.add(sessionId);

        if (loadedIds.size === uniqueSessionIds.length) {
          onData({ ...attendanceMap });
        }
      },
      (err) => {
        if (!active || failed) return;

        failed = true;
        cleanupAll();
        onError(err);
      },
    );

    unsubscribes.push(unsub);
  }

  return cleanupAll;
}

// ==========================================
// FR-17: PERHITUNGAN KETERLAMBATAN
// ==========================================

/**
 * Menentukan apakah Praktikan terlambat berdasarkan:
 *
 * waktu presensi > openedAt + gracePeriodMenit
 *
 * Presensi tepat pada batas grace period tetap dianggap tepat waktu.
 *
 * Nilai ini hanya kandidat dari jam perangkat.
 * Keputusan akhir divalidasi Firestore Rules menggunakan request.time.
 */
function calculateLateStatus(
  attendanceTime: Date,
  sessionStartedAt: Date,
  gracePeriodMenit: number,
): boolean {
  const batasToleransi =
    sessionStartedAt.getTime() +
    gracePeriodMenit * 60 * 1000;

  return attendanceTime.getTime() > batasToleransi;
}

// ==========================================
// PENGIRIMAN PRESENSI PRAKTIKAN
// ==========================================

/**
 * Mengirim presensi berbasis lokasi ke:
 *
 * sessions/{sessionId}/attendance/{uid}
 *
 * Data Sprint 3 tetap dipertahankan:
 * uid, nama, waktu, labId, latitude, longitude, jarak.
 *
 * Tambahan Sprint 4:
 * isLate, gracePeriodMenit.
 *
 * Jika terlambat, dokumen denda dibuat dalam transaksi
 * yang sama dengan dokumen presensi.
 */
export async function submitPraktikanAttendance({
  sessionId,
  uid,
  nama,
  location,
  qrToken,
}: SubmitPraktikanAttendanceInput): Promise<SubmitPraktikanAttendanceResult> {
  const trimmedSessionId = sessionId.trim();
  const trimmedQrToken = qrToken.trim();

  if (!trimmedQrToken) {
    throw new Error('QR presensi tidak valid. Scan ulang QR dari asisten praktikum.');
  }
  const trimmedUid = uid.trim();
  const trimmedNama = nama.trim();

  // ----------------------------------------
  // VALIDASI INPUT
  // ----------------------------------------

  if (!trimmedSessionId) {
    throw new Error('ID sesi wajib diisi.');
  }

  if (!trimmedUid) {
    throw new Error(
      'Identitas akun tidak ditemukan. Silakan login kembali.',
    );
  }

  if (!trimmedNama) {
    throw new Error(
      'Nama praktikan wajib diisi pada profil akun.',
    );
  }

  if (
    !isValidCoordinate(
      location.latitude,
      location.longitude,
    )
  ) {
    throw new Error(
      'Koordinat perangkat tidak valid. Ambil ulang lokasi lalu coba lagi.',
    );
  }

  // ----------------------------------------
  // REFERENSI FIRESTORE
  // ----------------------------------------

  const sessionRef = doc(
    db,
    'sessions',
    trimmedSessionId,
  );

  const attendanceRef = doc(
    db,
    'sessions',
    trimmedSessionId,
    'attendance',
    trimmedUid,
  );

  // ----------------------------------------
  // MEMBACA SESI DAN PRESENSI
  // ----------------------------------------

  let sessionSnap;
  let attendanceSnap;

  try {
    [sessionSnap, attendanceSnap] = await Promise.all([
      getDoc(sessionRef),
      getDoc(attendanceRef),
    ]);
  } catch (err) {
    throw mapPraktikanFirestoreError(err);
  }

  if (!sessionSnap.exists()) {
    throw new Error(
      'Sesi praktikum tidak ditemukan.',
    );
  }

  if (attendanceSnap.exists()) {
    throw new Error(
      'Kamu sudah melakukan presensi pada sesi ini.',
    );
  }

  const sessionData = sessionSnap.data();

  validateSessionOpenForAttendance(sessionData.status);

  // ----------------------------------------
  // MEMBACA WAKTU MULAI SESI
  // ----------------------------------------

  // openSession() pada session-service.ts menyimpan
  // openedAt menggunakan serverTimestamp().
  //
  // startedAt menjadi fallback untuk dokumen sesi lama.

  const sessionStartedAt =
    toDateOrNull(sessionData.openedAt) ??
    toDateOrNull(sessionData.startedAt);

  if (!sessionStartedAt) {
    throw new Error(
      'Waktu mulai sesi belum tersedia. Pastikan Asisten sudah membuka sesi.',
    );
  }

  // ----------------------------------------
  // MEMBACA LABORATORIUM
  // ----------------------------------------

  const labId = readString(sessionData.labId);

  if (!labId) {
    throw new Error(
      'Sesi ini belum memiliki titik lokasi. Hubungi Asisten untuk mengatur lokasi sesi.',
    );
  }

  let lab: RoomLocation | null;

  try {
    lab = await getRoomLocation(labId);
  } catch (err) {
    throw err instanceof Error
      ? err
      : mapPraktikanFirestoreError(err);
  }

  if (!lab) {
    throw new Error(
      'Koordinat titik lokasi sesi ini belum diatur Asisten. Presensi belum dapat dilakukan.',
    );
  }

  // ----------------------------------------
  // MEMBACA GRACE PERIOD (dibekukan di sesi saat dibuka)
  // ----------------------------------------

  const gracePeriodMenit = sessionData.gracePeriodMenit;
  const classId = readString(sessionData.classId) ?? '';

  if (typeof gracePeriodMenit !== 'number' || !Number.isInteger(gracePeriodMenit) || gracePeriodMenit < 0) {
    throw new Error(
      'Toleransi keterlambatan sesi ini belum tercatat. Minta Asisten menutup lalu membuka ulang sesi setelah Aslab mengatur kebijakan mata kuliah.',
    );
  }

  // ----------------------------------------
  // VALIDASI RADIUS LOKASI - SPRINT 3
  // ----------------------------------------

  const check = checkWithinRadius(
    location,
    lab,
    lab.radius,
  );

  if (!check.withinRadius) {
    throw new Error(
      `Kamu berada ${formatDistance(check.distance)} dari ${lab.name}, di luar radius presensi ${formatDistance(lab.radius)}.`,
    );
  }

  // ----------------------------------------
  // FR-17: KANDIDAT KETERLAMBATAN
  // ----------------------------------------

  // Jam perangkat hanya digunakan sebagai perkiraan awal.
  // Keputusan akhir diperiksa ulang oleh Firestore Rules.

  const attendanceTime = new Date();

  const isLate = calculateLateStatus(
    attendanceTime,
    sessionStartedAt,
    gracePeriodMenit,
  );

  // ----------------------------------------
  // REFERENSI DENDA
  // ----------------------------------------

  const fineId = `${trimmedSessionId}_${trimmedUid}`;

  const fineRef = doc(
    db,
    'fines',
    fineId,
  );

  // Digunakan untuk memberikan pesan error yang tepat jika
  // waktu server menetapkan terlambat tetapi nominal tidak valid.
  let missingFineConfiguration = false;

  // Nominal denda yang ikut tertulis pada percobaan yang berhasil (null = tidak terlambat).
  let createdFineAmount: number | null = null;

  // ----------------------------------------
  // FUNGSI TRANSAKSI PRESENSI
  // ----------------------------------------

  const writeAttendanceAttempt = async (
    candidateIsLate: boolean,
  ): Promise<void> => {
    createdFineAmount = null;
    await runTransaction(db, async (transaction) => {
      // Semua data harus dibaca sebelum transaksi mulai menulis.
      const [latestSession, latestAttendance] = await Promise.all([
        transaction.get(sessionRef),
        transaction.get(attendanceRef),
      ]);

      if (!latestSession.exists()) {
        throw new Error('Sesi praktikum tidak ditemukan.');
      }

      if (latestAttendance.exists()) {
        throw new Error(
          'Kamu sudah melakukan presensi pada sesi ini.',
        );
      }

      const latestSessionData = latestSession.data();

      validateSessionOpenForAttendance(
        latestSessionData.status,
      );

      if (latestSessionData.labId !== labId) {
        throw new Error(
          'Lokasi sesi berubah. Silakan muat ulang halaman presensi.',
        );
      }

      // Pastikan konfigurasi yang dipakai masih sesuai.
      const latestGracePeriod =
        latestSessionData.gracePeriodMenit;

      if (
        !Number.isInteger(latestGracePeriod) ||
        latestGracePeriod < 0 ||
        latestGracePeriod !== gracePeriodMenit
      ) {
        throw new Error(
          'Konfigurasi grace period berubah. Silakan muat ulang halaman presensi.',
        );
      }

      // ------------------------------------
      // VALIDASI NOMINAL DENDA TERBARU
      // ------------------------------------

      const latestNominalDenda =
        latestSessionData.nominalDenda;

      const validNominalDenda =
        typeof latestNominalDenda === 'number' &&
        Number.isSafeInteger(latestNominalDenda) &&
        latestNominalDenda > 0;

      // Jika kandidat terlambat tetapi nominal belum valid,
      // jangan membuat denda Rp0.
      //
      // Firestore Rules akan menolak transaksi ini apabila
      // waktu server memang menetapkan Praktikan terlambat.
      // Jika ternyata masih tepat waktu, percobaan ulang
      // dengan isLate=false tetap dapat berhasil.

      if (candidateIsLate && !validNominalDenda) {
        missingFineConfiguration = true;
      }

      // ------------------------------------
      // MEMBUAT DOKUMEN PRESENSI
      // ------------------------------------

      transaction.set(attendanceRef, {
        uid: trimmedUid,
        nama: trimmedNama,
        waktu: serverTimestamp(),
        labId,
        latitude: location.latitude,
        longitude: location.longitude,
        jarak: Math.round(check.distance * 10) / 10,
        isLate: candidateIsLate,
        gracePeriodMenit,
        // QR presensi: dicocokkan rules dengan sessions/{id}/private/qr.
        qrToken: trimmedQrToken,
      });

      // Penanda ini ditulis dalam transaksi yang sama dengan presensi.
      // Firestore Rules hanya mengizinkan false -> true jika dokumen
      // presensi milik Praktikan ikut dibuat pada transaksi tersebut.
      if (latestSessionData.hasAttendance !== true) {
        transaction.update(sessionRef, {
          hasAttendance: true,
        });
      }

      // ------------------------------------
      // MEMBUAT DENDA JIKA TERLAMBAT
      // ------------------------------------

      if (candidateIsLate && validNominalDenda) {
        createdFineAmount = latestNominalDenda;
        transaction.set(fineRef, {
          // ID dokumen presensi.
          attendanceId: trimmedUid,

          // Identitas Praktikan.
          userId: trimmedUid,

          // Identitas sesi, kelas, dan ruangan.
          sessionId: trimmedSessionId,
          classId,
          labId,

          // Nominal yang dibekukan pada sesi.
          nominal: latestNominalDenda,

          // Status awal denda.
          status: 'belum_dibayar',

          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  };

  // ----------------------------------------
  // PERCobaan PENYIMPANAN
  // ----------------------------------------

  try {
    await writeAttendanceAttempt(isLate);
  } catch (firstError) {
    const firstCode = (firstError as { code?: string })?.code;

    if (
      firstCode !== 'permission-denied' &&
      firstCode !== 'firestore/permission-denied'
    ) {
      throw await resolveAttendanceWriteError(
        firstError,
        sessionRef,
        attendanceRef,
      );
    }

    // Kandidat pertama mungkin berbeda dari waktu server.
    // Coba sekali lagi dengan nilai kebalikannya.
    try {
      await writeAttendanceAttempt(!isLate);
    } catch (retryError) {
      const retryCode = (retryError as { code?: string })?.code;

      if (
        retryCode !== 'permission-denied' &&
        retryCode !== 'firestore/permission-denied'
      ) {
        throw await resolveAttendanceWriteError(
          retryError,
          sessionRef,
          attendanceRef,
        );
      }

      const resolvedError = await resolveAttendanceWriteError(
        retryError,
        sessionRef,
        attendanceRef,
      );

      if (
        missingFineConfiguration &&
        resolvedError.message.startsWith(
          'Presensi ditolak oleh aturan keamanan.',
        )
      ) {
        throw new Error(
          'Presensi tidak dapat disimpan karena nominal denda sesi ini belum tercatat. Hubungi Aslab untuk mengatur denda mata kuliah.',
        );
      }

      throw resolvedError;
    }
  }

  // Terlambat: beri tahu Praktikan bahwa tagihan denda baru sudah dibuat.
  if (createdFineAmount !== null) {
    void notifyFineCreated({ uid: trimmedUid, fineId, sessionId: trimmedSessionId, amount: createdFineAmount });
  }

  return {
    lab,
    check,
  };
}
