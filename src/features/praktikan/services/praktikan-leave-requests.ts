import { FirebaseError } from 'firebase/app';
import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { notifyLeaveSubmitted } from '@/features/notifications/services/notification-triggers';

import { db } from '@/lib/firebase';
import type {
  LeaveAiAnalysisStatus,
  LeaveAiSentiment,
  LeaveRequestDoc,
  LeaveRequestStatus,
  SubmitLeaveRequestInput,
} from '@/features/praktikan/types';
import {
  LEAVE_AI_CATEGORY_MAX_LENGTH,
  validateLeaveReason,
} from '@/features/praktikan/utils/leave-validation';
import {
  mapPraktikanFirestoreError,
  readString,
  toDateOrNull,
} from '@/features/praktikan/services/firestore-helpers';

const VALID_LEAVE_STATUSES = new Set<LeaveRequestStatus>([
  'menunggu',
  'diterima',
  'ditolak',
]);

const VALID_AI_SENTIMENTS = new Set<LeaveAiSentiment>([
  'positif',
  'netral',
  'negatif',
]);

const VALID_AI_ANALYSIS_STATUSES = new Set<LeaveAiAnalysisStatus>([
  'berhasil',
  'tidak_tersedia',
]);

function parseLeaveRequestStatus(
  value: unknown,
  docId: string,
): LeaveRequestStatus {
  if (
    typeof value === 'string' &&
    VALID_LEAVE_STATUSES.has(value as LeaveRequestStatus)
  ) {
    return value as LeaveRequestStatus;
  }

  throw new Error(
    `Status pengajuan izin (${docId}) tidak dikenali: ${String(value ?? 'kosong')}.`,
  );
}

function parseLeaveAiSentiment(
  value: unknown,
  docId: string,
): LeaveAiSentiment | null {
  if (value === undefined || value === null) {
    return null;
  }

  if (
    typeof value === 'string' &&
    VALID_AI_SENTIMENTS.has(value as LeaveAiSentiment)
  ) {
    return value as LeaveAiSentiment;
  }

  throw new Error(
    `Sentimen AI pengajuan izin (${docId}) tidak dikenali.`,
  );
}

function parseLeaveAiAnalysisStatus(
  value: unknown,
  docId: string,
): LeaveAiAnalysisStatus | null {
  if (value === undefined || value === null) {
    return null;
  }

  if (
    typeof value === 'string' &&
    VALID_AI_ANALYSIS_STATUSES.has(value as LeaveAiAnalysisStatus)
  ) {
    return value as LeaveAiAnalysisStatus;
  }

  throw new Error(
    `Status analisis AI pengajuan izin (${docId}) tidak dikenali.`,
  );
}

function mapLeaveRequestDoc(
  id: string,
  data: Record<string, unknown>,
): LeaveRequestDoc {
  const uid = readString(data.uid);
  if (!uid) {
    throw new Error(
      `Dokumen pengajuan izin (${id}) tidak memiliki field "uid" yang valid.`,
    );
  }

  const sessionId = readString(data.sessionId);
  if (!sessionId) {
    throw new Error(
      `Dokumen pengajuan izin (${id}) tidak memiliki field "sessionId" yang valid.`,
    );
  }

  const alasan = readString(data.alasan);
  if (!alasan) {
    throw new Error(
      `Dokumen pengajuan izin (${id}) tidak memiliki field "alasan" yang valid.`,
    );
  }

  return {
    id,
    uid,
    nama: readString(data.nama) ?? null,
    sessionId,
    alasan,
    kategoriAI: readString(data.kategoriAI) ?? null,
    sentimenAI: parseLeaveAiSentiment(data.sentimenAI, id),
    statusAnalisisAI: parseLeaveAiAnalysisStatus(
      data.statusAnalisisAI,
      id,
    ),
    status: parseLeaveRequestStatus(data.status, id),
    createdAt: toDateOrNull(data.createdAt),
    reviewedBy: readString(data.reviewedBy) ?? null,
    reviewedAt: toDateOrNull(data.reviewedAt),
    catatanAsisten: readString(data.catatanAsisten) ?? null,
  };
}

function getCreatedAtSortTimestamp(createdAt: Date | null): number {
  // Pending serverTimestamp() writes briefly emit null; place them at the top until settled.
  return createdAt ? createdAt.getTime() : Number.MAX_SAFE_INTEGER;
}

function compareLeaveRequestsNewestFirst(
  a: LeaveRequestDoc,
  b: LeaveRequestDoc,
): number {
  const timeDiff =
    getCreatedAtSortTimestamp(b.createdAt) -
    getCreatedAtSortTimestamp(a.createdAt);

  if (timeDiff !== 0) {
    return timeDiff;
  }

  return a.id.localeCompare(b.id);
}

function normalizeKategoriAI(
  kategoriAI: string | null | undefined,
): string | null {
  if (kategoriAI === undefined || kategoriAI === null) {
    return null;
  }

  if (typeof kategoriAI !== 'string') {
    throw new Error(
      'Kategori AI pengajuan izin harus berupa teks atau null.',
    );
  }

  const trimmed = kategoriAI.trim();

  if (!trimmed) {
    return null;
  }

  if (trimmed.length > LEAVE_AI_CATEGORY_MAX_LENGTH) {
    throw new Error(
      `Kategori AI pengajuan izin maksimal ${LEAVE_AI_CATEGORY_MAX_LENGTH} karakter.`,
    );
  }

  return trimmed;
}

function validateSubmitInput(input: SubmitLeaveRequestInput): {
  sessionId: string;
  uid: string;
  nama: string;
  alasan: string;
  kategoriAI: string | null;
  sentimenAI: LeaveAiSentiment | null;
  statusAnalisisAI: LeaveAiAnalysisStatus;
} {
  const sessionId =
    typeof input.sessionId === 'string' ? input.sessionId.trim() : '';

  if (!sessionId) {
    throw new Error('ID sesi wajib diisi untuk mengajukan izin.');
  }

  const uid = typeof input.uid === 'string' ? input.uid.trim() : '';

  if (!uid) {
    throw new Error('UID praktikan wajib diisi untuk mengajukan izin.');
  }

  const nama = typeof input.nama === 'string' ? input.nama.trim() : '';

  if (!nama) {
    throw new Error('Nama praktikan wajib diisi untuk mengajukan izin.');
  }

  const reasonError = validateLeaveReason(input.alasan);

  if (reasonError) {
    throw new Error(reasonError);
  }

  const sentimenAI = input.sentimenAI ?? null;

  if (
    sentimenAI !== null &&
    !VALID_AI_SENTIMENTS.has(sentimenAI)
  ) {
    throw new Error('Hasil sentimen AI tidak dikenali.');
  }

  const statusAnalisisAI =
    input.statusAnalisisAI ??
    (sentimenAI !== null ? 'berhasil' : 'tidak_tersedia');

  if (!VALID_AI_ANALYSIS_STATUSES.has(statusAnalisisAI)) {
    throw new Error('Status analisis AI tidak dikenali.');
  }

  if (
    (statusAnalisisAI === 'berhasil' && sentimenAI === null) ||
    (statusAnalisisAI === 'tidak_tersedia' && sentimenAI !== null)
  ) {
    throw new Error(
      'Hasil sentimen AI tidak sesuai dengan status analisisnya.',
    );
  }

  return {
    sessionId,
    uid,
    nama,
    alasan: input.alasan.trim(),
    kategoriAI: normalizeKategoriAI(input.kategoriAI),
    sentimenAI,
    statusAnalisisAI,
  };
}

async function resolveLeaveWritePermissionError(
  uid: string,
  sessionId: string,
  originalError: FirebaseError,
): Promise<Error> {
  const duplicateQuery = query(
    collection(db, 'leaveRequests'),
    where('uid', '==', uid),
    where('sessionId', '==', sessionId),
    limit(1),
  );

  const attendanceRef = doc(
    db,
    'sessions',
    sessionId,
    'attendance',
    uid,
  );

  let duplicateSnap;
  let attendanceSnap;
  let sessionSnap;

  try {
    [duplicateSnap, attendanceSnap, sessionSnap] = await Promise.all([
      getDocs(duplicateQuery),
      getDoc(attendanceRef),
      getDoc(doc(db, 'sessions', sessionId)),
    ]);
  } catch (checkError) {
    const checkCode = (checkError as { code?: string })?.code;

    if (
      checkCode &&
      checkCode !== 'permission-denied' &&
      checkCode !== 'firestore/permission-denied'
    ) {
      return mapPraktikanFirestoreError(checkError);
    }

    // Confirmation checks failed with permission/unknown; surface original Firestore error.
    return mapPraktikanFirestoreError(originalError);
  }

  if (!duplicateSnap.empty) {
    return new Error(
      'Pengajuan izin ditolak karena Anda sudah mengajukan izin untuk sesi ini sebelumnya.',
    );
  }

  if (attendanceSnap.exists()) {
    return new Error(
      'Pengajuan izin ditolak karena presensi Anda pada sesi ini sudah tercatat.',
    );
  }

  return new Error(
    'Pengajuan izin ditolak oleh aturan akses Firestore. Pastikan Anda login dengan akun Praktikan dan isi alasan sesuai ketentuan.',
  );
}

/**
 * Subscribe real-time ke seluruh pengajuan izin milik Praktikan saat ini.
 * Menggunakan filter uid agar sesuai dengan Firestore Rules.
 */
export function subscribeMyLeaveRequests(
  uid: string,
  onData: (requests: LeaveRequestDoc[]) => void,
  onError: (error: Error) => void,
): () => void {
  const trimmedUid = typeof uid === 'string' ? uid.trim() : '';

  if (!trimmedUid) {
    throw new Error(
      'UID praktikan wajib diisi untuk memantau pengajuan izin.',
    );
  }

  let active = true;

  const leaveRequestsQuery = query(
    collection(db, 'leaveRequests'),
    where('uid', '==', trimmedUid),
  );

  const unsubscribe = onSnapshot(
    leaveRequestsQuery,
    (snapshot) => {
      if (!active) {
        return;
      }

      try {
        const mapped = snapshot.docs.map((docSnap) =>
          mapLeaveRequestDoc(
            docSnap.id,
            docSnap.data() as Record<string, unknown>,
          ),
        );

        mapped.sort(compareLeaveRequestsNewestFirst);
        onData(mapped);
      } catch (error) {
        onError(mapPraktikanFirestoreError(error));
      }
    },
    (error) => {
      if (!active) {
        return;
      }

      onError(mapPraktikanFirestoreError(error));
    },
  );

  return () => {
    active = false;
    unsubscribe();
  };
}

/**
 * Mengirim pengajuan izin baru milik Praktikan ke `leaveRequests/{sessionId}_{uid}`.
 * Bila pengajuan sebelumnya DITOLAK, dokumen yang sama diajukan ulang (status kembali "menunggu").
 * Melakukan pra-cek duplikasi via query `where(uid) + where(sessionId)` dan pra-cek
 * kehadiran di `sessions/{sessionId}/attendance/{uid}` sebelum menulis dokumen.
 */
export async function submitPraktikanLeaveRequest(
  input: SubmitLeaveRequestInput,
): Promise<void> {
  const {
    sessionId,
    uid,
    nama,
    alasan,
    kategoriAI,
    sentimenAI,
    statusAnalisisAI,
  } = validateSubmitInput(input);

  // Query berdasarkan uid + sessionId karena rules membatasi
  // pembacaan dokumen leaveRequests yang belum ada.
  const duplicateQuery = query(
    collection(db, 'leaveRequests'),
    where('uid', '==', uid),
    where('sessionId', '==', sessionId),
    limit(1),
  );

  const attendanceRef = doc(
    db,
    'sessions',
    sessionId,
    'attendance',
    uid,
  );

  let duplicateSnap;
  let attendanceSnap;
  let sessionSnap;

  try {
    [duplicateSnap, attendanceSnap, sessionSnap] = await Promise.all([
      getDocs(duplicateQuery),
      getDoc(attendanceRef),
      getDoc(doc(db, 'sessions', sessionId)),
    ]);
  } catch (error) {
    throw mapPraktikanFirestoreError(error);
  }

  // Pengajuan yang DITOLAK boleh diajukan ulang: dokumen yang sama dikembalikan ke
  // "menunggu" dengan alasan baru, dan keputusan Asprak sebelumnya dihapus.
  const existingStatus = duplicateSnap.empty ? null : duplicateSnap.docs[0].data().status;
  if (existingStatus !== null && existingStatus !== 'ditolak') {
    throw new Error('Anda sudah pernah mengajukan izin untuk sesi ini.');
  }

  if (attendanceSnap.exists()) {
    throw new Error(
      'Pengajuan izin tidak dapat dikirim karena presensi Anda pada sesi ini sudah tercatat.',
    );
  }

  const classId = sessionSnap.exists() ? sessionSnap.data().classId : null;
  if (typeof classId !== 'string' || !classId) {
    throw new Error('Sesi ini tidak terhubung ke kelas. Hubungi Asisten.');
  }

  const leaveDocRef = doc(
    db,
    'leaveRequests',
    `${sessionId}_${uid}`,
  );

  if (existingStatus === 'ditolak') {
    try {
      await updateDoc(leaveDocRef, {
        alasan,
        kategoriAI,
        sentimenAI,
        statusAnalisisAI,
        status: 'menunggu',
        createdAt: serverTimestamp(),
        reviewedBy: deleteField(),
        reviewedAt: deleteField(),
        catatanAsisten: deleteField(),
      });
    } catch (error) {
      if (error instanceof FirebaseError && error.code === 'permission-denied') {
        throw new Error(
          'Pengajuan ulang ditolak oleh aturan akses Firestore. Pastikan sesi masih berlangsung dan aturan pengajuan ulang sudah dipasang.',
        );
      }
      throw mapPraktikanFirestoreError(error);
    }
    void notifyLeaveSubmitted({ sessionId, praktikanName: nama });
    return;
  }

  try {
    await setDoc(leaveDocRef, {
      uid,
      nama,
      sessionId,
      classId,
      alasan,
      kategoriAI,
      sentimenAI,
      statusAnalisisAI,
      status: 'menunggu',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    if (
      error instanceof FirebaseError &&
      error.code === 'permission-denied'
    ) {
      throw await resolveLeaveWritePermissionError(
        uid,
        sessionId,
        error,
      );
    }

    throw mapPraktikanFirestoreError(error);
  }
  // Riwayat notifikasi untuk Asprak kelas ini (gagal kirim tidak membatalkan pengajuan).
  void notifyLeaveSubmitted({ sessionId, praktikanName: nama });
}

/**
 * Subscribe real-time ke pengajuan izin Praktikan untuk satu sesi.
 * Query dibatasi berdasarkan UID dan sessionId agar sesuai Firestore Rules.
 */
export function subscribeMyLeaveRequestForSession(
  uid: string,
  sessionId: string,
  onData: (request: LeaveRequestDoc | null) => void,
  onError: (error: Error) => void,
): () => void {
  const trimmedUid = typeof uid === 'string' ? uid.trim() : '';
  const trimmedSessionId =
    typeof sessionId === 'string' ? sessionId.trim() : '';

  if (!trimmedUid || !trimmedSessionId) {
    onError(new Error('UID atau ID sesi tidak valid.'));
    return () => {};
  }

  const leaveRequestQuery = query(
    collection(db, 'leaveRequests'),
    where('uid', '==', trimmedUid),
    where('sessionId', '==', trimmedSessionId),
    limit(1),
  );

  let active = true;

  const unsubscribe = onSnapshot(
    leaveRequestQuery,
    (snapshot) => {
      if (!active) return;

      try {
        const document = snapshot.docs[0];

        onData(
          document
            ? mapLeaveRequestDoc(
                document.id,
                document.data() as Record<string, unknown>,
              )
            : null,
        );
      } catch (error) {
        onError(mapPraktikanFirestoreError(error));
      }
    },
    (error) => {
      if (!active) return;
      onError(mapPraktikanFirestoreError(error));
    },
  );

  return () => {
    active = false;
    unsubscribe();
  };
}
