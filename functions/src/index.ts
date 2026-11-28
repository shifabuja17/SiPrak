import {initializeApp} from "firebase-admin/app";

import {
  FieldValue,
  getFirestore,
  Timestamp,
  type DocumentData,
} from "firebase-admin/firestore";

import {setGlobalOptions} from "firebase-functions";
import * as logger from "firebase-functions/logger";

import {
  onDocumentCreated,
  onDocumentUpdated,
} from "firebase-functions/v2/firestore";

// ==========================================
// INITIALIZE FIREBASE ADMIN
// ==========================================

initializeApp();

const db = getFirestore();

// Maksimal jumlah instance Cloud Functions.
setGlobalOptions({
  maxInstances: 10,
});

// ==========================================
// HELPER
// ==========================================

/**
 * Mengubah Firestore Timestamp atau Date menjadi milidetik.
 *
 * @param {unknown} value Nilai timestamp yang akan diperiksa.
 * @return {number | null} Waktu dalam milidetik atau null.
 */
function toTimestampMillis(value: unknown): number | null {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }

  if (value instanceof Date) {
    const milliseconds = value.getTime();
    return Number.isNaN(milliseconds) ? null : milliseconds;
  }

  return null;
}

/**
 * Memeriksa apakah nilai merupakan bilangan bulat non-negatif.
 *
 * @param {unknown} value Nilai yang akan diperiksa.
 * @return {boolean} True jika nilai valid.
 */
function isNonNegativeInteger(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

// ==========================================
// OTOMATIS MEMBUAT TAGIHAN DENDA
// ==========================================

/**
 * Trigger ketika dokumen presensi baru dibuat.
 *
 * Path:
 * sessions/{sessionId}/attendance/{uid}
 *
 * Alur:
 * 1. Membaca data presensi.
 * 2. Mengambil waktu mulai sesi.
 * 3. Mengambil grace period dan nominal denda.
 * 4. Menghitung keterlambatan menggunakan waktu server.
 * 5. Memperbarui isLate pada dokumen presensi.
 * 6. Membuat satu tagihan jika terlambat.
 *
 * ID tagihan diturunkan dari sessionId dan uid
 * agar satu presensi hanya menghasilkan satu tagihan.
 */
export const createFineForLateAttendance = onDocumentCreated(
  {
    document: "sessions/{sessionId}/attendance/{uid}",
    retry: true,
  },
  async (event) => {
    if (!event.data) {
      logger.warn("Event presensi tidak memiliki data.");
      return;
    }

    const {sessionId, uid} = event.params;

    logger.info("Memproses presensi praktikan.", {
      sessionId,
      uid,
    });

    // ======================================
    // REFERENSI FIRESTORE
    // ======================================

    const attendanceRef = db.doc(
      `sessions/${sessionId}/attendance/${uid}`,
    );

    const sessionRef = db.doc(
      `sessions/${sessionId}`,
    );

    /**
     * ID dokumen denda dibuat dari gabungan
     * sessionId dan uid agar unik per presensi.
     */
    const attendanceId = uid;
    const fineId = `${sessionId}_${uid}`;

    const fineRef = db.collection("fines").doc(fineId);
    const leaveRequestRef = db.doc(`leaveRequests/${sessionId}_${uid}`,);

    // ======================================
    // TRANSAKSI
    // ======================================

    const result = await db.runTransaction(async (transaction) => {
      // Membaca dokumen presensi terbaru.
      const attendanceSnapshot = await transaction.get(
        attendanceRef,
      );

      if (!attendanceSnapshot.exists) {
        return {
          status: "skipped",
          reason: "Dokumen presensi tidak ditemukan.",
        };
      }

      // Periksa apakah Praktikan sudah memiliki izin yang diterima.
      const leaveRequestSnapshot = await transaction.get(
        leaveRequestRef,
      );

      const hasApprovedLeave =
        leaveRequestSnapshot.exists &&
        leaveRequestSnapshot.data()?.status === "diterima";

      const attendance = attendanceSnapshot.data()!;

      // ====================================
      // VALIDASI PRESENSI ASLI
      // ====================================

      /**
       * Dokumen yang dibuat oleh Asisten
       * ketika mengoreksi peserta yang belum
       * presensi tidak mempunyai field waktu.
       *
       * Karena bukan presensi lokasi sungguhan,
       * dokumen tersebut tidak boleh menghasilkan denda.
       */
      const attendanceTime = toTimestampMillis(
        attendance.waktu,
      );

      if (attendanceTime === null) {
        return {
          status: "skipped",
          reason: "Dokumen tidak memiliki waktu presensi asli.",
        };
      }

      /**
       * Dokumen yang sudah dikoreksi menjadi
       * tidak hadir tidak menghasilkan denda
       * keterlambatan.
       *
       * Dokumen presensi Sprint 3 yang belum
       * memiliki field status dianggap hadir.
       */
      if (
        attendance.status !== undefined &&
        attendance.status !== null &&
        attendance.status !== "hadir"
      ) {
        return {
          status: "skipped",
          reason: "Status presensi bukan hadir.",
        };
      }

      // ====================================
      // MEMBACA DATA SESI
      // ====================================

      const sessionSnapshot = await transaction.get(
        sessionRef,
      );

      if (!sessionSnapshot.exists) {
        throw new Error(
          `Sesi ${sessionId} tidak ditemukan.`,
        );
      }

      const session = sessionSnapshot.data()!;

      /**
       * openedAt merupakan timestamp ketika
       * Asisten membuka sesi.
       *
       * startedAt menjadi fallback untuk
       * dokumen sesi versi sebelumnya.
       */
      const sessionStartedAt =
        toTimestampMillis(session.openedAt) ??
        toTimestampMillis(session.startedAt);

      if (sessionStartedAt === null) {
        throw new Error(
          `Waktu mulai sesi ${sessionId} belum tersedia.`,
        );
      }

      // ====================================
      // MEMBACA DATA LABORATORIUM
      // ====================================

      const labId = attendance.labId;

      if (
        typeof labId !== "string" ||
        labId.trim().length === 0
      ) {
        throw new Error(
          "Dokumen presensi tidak memiliki labId yang valid.",
        );
      }

      if (
        typeof session.labId !== "string" ||
        session.labId !== labId
      ) {
        throw new Error(
          "labId pada presensi tidak sesuai dengan laboratorium sesi.",
        );
      }

      const labRef = db.doc(
        `laboratories/${labId}`,
      );

      const laboratorySnapshot = await transaction.get(
        labRef,
      );

      if (!laboratorySnapshot.exists) {
        throw new Error(
          `Laboratorium ${labId} tidak ditemukan.`,
        );
      }

      const laboratory = laboratorySnapshot.data()!;

      // ====================================
      // VALIDASI KONFIGURASI
      // ====================================

      const gracePeriodMenit =
        laboratory.gracePeriodMenit;

      if (!isNonNegativeInteger(gracePeriodMenit)) {
        throw new Error(
          `Grace period laboratorium ${labId} belum valid.`,
        );
      }

      // ====================================
      // PERHITUNGAN KETERLAMBATAN
      // ====================================

      const batasToleransi =
        sessionStartedAt +
        gracePeriodMenit * 60 * 1000;

      /**
       * Aturan SRS:
       *
       * Terlambat jika:
       * waktu presensi > waktu mulai + grace period.
       *
       * Tepat pada batas toleransi = tepat waktu.
       */
      const isLate = attendanceTime > batasToleransi;

      // ====================================
      // MEMBACA TAGIHAN YANG SUDAH ADA
      // ====================================

      const fineSnapshot = await transaction.get(
        fineRef,
      );

      // ====================================
      // UPDATE DATA PRESENSI
      // ====================================

      const attendanceUpdates: DocumentData = {};

      /**
       * Nilai dari client tidak dipercaya.
       * Backend menghitung ulang dan menimpa
       * hasil isLate menggunakan waktu Firestore.
       */
      if (attendance.isLate !== isLate) {
        attendanceUpdates.isLate = isLate;
      }

      if (
        attendance.gracePeriodMenit !== gracePeriodMenit
      ) {
        attendanceUpdates.gracePeriodMenit =
          gracePeriodMenit;
      }

      if (!attendance.lateVerifiedAt) {
        attendanceUpdates.lateVerifiedAt =
          FieldValue.serverTimestamp();
      }

      if (Object.keys(attendanceUpdates).length > 0) {
        transaction.update(
          attendanceRef,
          attendanceUpdates,
        );
      }

      // ====================================
      // JIKA TIDAK TERLAMBAT
      // ====================================

      if (!isLate) {
        return {
          status: "on-time",
          isLate: false,
        };
      }

      // Praktikan dengan izin diterima tidak dikenai denda.
      if (hasApprovedLeave) {
        return {
          status: "excused-by-approved-leave",
          sessionId,
          uid,
        };
      }

      // ====================================
      // MEMBACA NOMINAL DENDA
      // ====================================

      const nominalDenda = laboratory.nominalDenda;

      if (
        !isNonNegativeInteger(nominalDenda) ||
        nominalDenda <= 0
      ) {
        throw new Error(
          `Nominal denda laboratorium ${labId} belum ` +
            "dikonfigurasi dengan benar.",
        );
      }

      // ====================================
      // CEK DUPLIKASI TAGIHAN
      // ====================================

      if (fineSnapshot.exists) {
        logger.info(
          "Tagihan sudah tersedia. Tidak membuat tagihan kedua.",
          {
            attendanceId,
            fineId,
            sessionId,
            uid,
          },
        );

        return {
          status: "already-exists",
          attendanceId,
          fineId,
        };
      }

      // ====================================
      // BUAT TAGIHAN OTOMATIS
      // ====================================

      transaction.create(fineRef, {
        // ID dokumen presensi.
        attendanceId,

        // Identitas praktikan.
        userId: uid,

        // Identitas sesi dan laboratorium.
        sessionId,
        labId,

        // Nominal berdasarkan konfigurasi laboratorium.
        nominal: nominalDenda,

        // Status awal tagihan.
        status: "belum_dibayar",

        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      return {
        status: "created",
        attendanceId,
        fineId,
        nominal: nominalDenda,
        sessionId,
        uid,
      };
    });

    // ======================================
    // LOG HASIL PEMROSESAN
    // ======================================

    if (result.status === "created") {
      logger.info("Tagihan denda berhasil dibuat.", result);
    } else if (result.status === "on-time") {
      logger.info(
        "Praktikan presensi tepat waktu. Tidak ada tagihan.",
        {
          sessionId,
          uid,
        },
      );
    } else if (result.status === "already-exists") {
      logger.info(
        "Tagihan sudah pernah dibuat. Tidak ada duplikasi.",
        result,
      );
    } else {
      logger.warn(
        "Pembuatan tagihan dilewati.",
        result,
      );
    }
  },
);


// ==========================================
// PEMBEBASAN DENDA KARENA IZIN DITERIMA
// ==========================================

/**
 * Trigger ketika status pengajuan izin diperbarui menjadi diterima.
 *
 * Path:
 * leaveRequests/{requestId}
 *
 * Alur:
 * 1. Memastikan status berubah menjadi diterima.
 * 2. Membaca kembali dokumen izin dan tagihan denda.
 * 3. Memastikan izin masih berstatus diterima.
 * 4. Membebaskan tagihan jika masih belum dibayar.
 * 5. Mempertahankan tagihan yang sudah dibayar atau diproses.
 */
export const waiveFineForApprovedLeave = onDocumentUpdated(
  {
    document: "leaveRequests/{requestId}",
    retry: true,
  },
  async (event) => {
    if (!event.data) {
      logger.warn("Event pengajuan izin tidak memiliki data.");
      return;
    }

    const before = event.data.before.data();
    const after = event.data.after.data();

    // Jalankan hanya ketika status berubah menjadi diterima.
    if (
      before.status === "diterima" ||
      after.status !== "diterima"
    ) {
      return;
    }

    const uid = after.uid;
    const sessionId = after.sessionId;

    if (
      typeof uid !== "string" ||
      uid.trim().length === 0 ||
      typeof sessionId !== "string" ||
      sessionId.trim().length === 0
    ) {
      logger.error(
        "Pengajuan izin tidak memiliki uid atau sessionId valid.",
        {requestId: event.params.requestId},
      );
      return;
    }

    const leaveRequestRef = event.data.after.ref;

    const fineId = `${sessionId}_${uid}`;
    const fineRef = db.collection("fines").doc(fineId);

    const result = await db.runTransaction(async (transaction) => {
      // Seluruh dokumen harus dibaca sebelum melakukan write.
      const [leaveSnapshot, fineSnapshot] = await Promise.all([
        transaction.get(leaveRequestRef),
        transaction.get(fineRef),
      ]);

      if (!leaveSnapshot.exists) {
        return {status: "leave-request-not-found"};
      }

      const leaveRequest = leaveSnapshot.data()!;

      // Pastikan izin masih diterima.
      if (leaveRequest.status !== "diterima") {
        return {status: "leave-not-approved"};
      }

      if (!fineSnapshot.exists) {
        return {status: "no-fine"};
      }

      const fine = fineSnapshot.data()!;

      // Mencegah pembebasan berulang.
      if (fine.status === "dibebaskan") {
        return {status: "already-waived"};
      }

      // Hanya tagihan yang belum dibayar yang dapat dibebaskan.
      if (fine.status !== "belum_dibayar") {
        return {
          status: "fine-not-waivable",
          currentStatus: fine.status,
        };
      }

      transaction.update(fineRef, {
        status: "dibebaskan",
        leaveRequestId: event.params.requestId,
        waiverReason: "izin_diterima",
        waivedBy:
          typeof leaveRequest.reviewedBy === "string" ?
            leaveRequest.reviewedBy :
            null,
        waivedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      return {
        status: "waived",
        fineId,
        sessionId,
        uid,
      };
    });

    if (result.status === "waived") {
      logger.info("Tagihan denda berhasil dibebaskan.", result);
    } else {
      logger.info(
        "Pembebasan denda tidak dilakukan.",
        {
          ...result,
          requestId: event.params.requestId,
        },
      );
    }
  },
);
