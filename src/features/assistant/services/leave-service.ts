import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/lib/firebase';
import { notifyLeaveDecision } from '@/features/notifications/services/notification-triggers';
import type { NotificationDispatchResult } from '@/features/notifications/types';
import type {
  LeaveAiAnalysisStatus,
  LeaveAiSentiment,
} from '@/features/praktikan/types';

export type LeaveRequestStatus =
  | 'menunggu'
  | 'diterima'
  | 'ditolak';

export interface LeaveRequestRecord {
  id: string;
  uid: string;
  nama: string;
  sessionId: string;
  alasan: string;
  kategoriAI: string | null;
  sentimenAI: LeaveAiSentiment | null;
  statusAnalisisAI: LeaveAiAnalysisStatus | null;
  status: LeaveRequestStatus;
  createdAt: Date | null;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  catatanAsisten: string | null;
}

interface TimestampLike {
  toDate: () => Date;
}

const VALID_STATUSES = new Set<LeaveRequestStatus>([
  'menunggu',
  'diterima',
  'ditolak',
]);

const VALID_SENTIMENTS = new Set<LeaveAiSentiment>([
  'positif',
  'netral',
  'negatif',
]);

const VALID_ANALYSIS_STATUSES = new Set<LeaveAiAnalysisStatus>([
  'berhasil',
  'tidak_tersedia',
]);

function convertTimestamp(value: unknown): Date | null {
  if (value instanceof Date) {
    return value;
  }

  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as TimestampLike).toDate === 'function'
  ) {
    return (value as TimestampLike).toDate();
  }

  return null;
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : null;
}

function parseLeaveRequestStatus(value: unknown): LeaveRequestStatus {
  if (
    typeof value === 'string' &&
    VALID_STATUSES.has(value as LeaveRequestStatus)
  ) {
    return value as LeaveRequestStatus;
  }

  throw new Error('Status pengajuan izin tidak valid.');
}

function parseSentiment(value: unknown): LeaveAiSentiment | null {
  if (
    typeof value === 'string' &&
    VALID_SENTIMENTS.has(value as LeaveAiSentiment)
  ) {
    return value as LeaveAiSentiment;
  }

  return null;
}

function parseAnalysisStatus(value: unknown): LeaveAiAnalysisStatus | null {
  if (
    typeof value === 'string' &&
    VALID_ANALYSIS_STATUSES.has(value as LeaveAiAnalysisStatus)
  ) {
    return value as LeaveAiAnalysisStatus;
  }

  return null;
}

function mapLeaveRequest(
  id: string,
  data: Record<string, unknown>,
): LeaveRequestRecord {
  return {
    id,
    uid: readString(data.uid) ?? '',
    nama: readString(data.nama) ?? 'Nama tidak tersedia',
    sessionId: readString(data.sessionId) ?? '',
    alasan: readString(data.alasan) ?? '',
    kategoriAI: readString(data.kategoriAI),
    sentimenAI: parseSentiment(data.sentimenAI),
    statusAnalisisAI: parseAnalysisStatus(data.statusAnalisisAI),
    status: parseLeaveRequestStatus(data.status),
    createdAt: convertTimestamp(data.createdAt),
    reviewedBy: readString(data.reviewedBy),
    reviewedAt: convertTimestamp(data.reviewedAt),
    catatanAsisten: readString(data.catatanAsisten),
  };
}

// Mengambil daftar pengajuan izin secara real-time.
export function subscribeLeaveRequests(
  onData: (requests: LeaveRequestRecord[]) => void,
  onError?: (error: Error) => void,
) {
  const requestsQuery = query(
    collection(db, 'leaveRequests'),
    orderBy('createdAt', 'desc'),
  );

  return onSnapshot(
    requestsQuery,
    (snapshot) => {
      try {
        const requests = snapshot.docs.map((item) =>
          mapLeaveRequest(
            item.id,
            item.data() as Record<string, unknown>,
          ),
        );

        onData(requests);
      } catch (error) {
        onError?.(
          error instanceof Error
            ? error
            : new Error('Gagal memproses data pengajuan izin.'),
        );
      }
    },
    (error) => {
      console.error('Gagal mengambil pengajuan izin:', error);
      onError?.(error);
    },
  );
}

// Mengambil pengajuan izin hanya dari sesi yang boleh diakses Asprak.
export function subscribeLeaveRequestsBySessionIds(
  sessionIds: string[],
  onData: (requests: LeaveRequestRecord[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const validSessionIds = Array.from(
    new Set(
      sessionIds
        .filter((id) => typeof id === 'string')
        .map((id) => id.trim())
        .filter((id) => id.length > 0),
    ),
  );

  if (validSessionIds.length === 0) {
    onData([]);
    return () => {};
  }

  let active = true;

  const requestsBySession = new Map<
    string,
    Map<string, LeaveRequestRecord>
  >();

  const readySessionIds = new Set<string>();

  function emitRequests() {
    if (!active || readySessionIds.size !== validSessionIds.length) {
      return;
    }

    const requests = Array.from(requestsBySession.values())
      .flatMap((items) => Array.from(items.values()))
      .sort(
        (a, b) =>
          (b.createdAt?.getTime() ?? 0) -
          (a.createdAt?.getTime() ?? 0),
      );

    onData(requests);
  }

  const unsubscribers = validSessionIds.map((sessionId) => {
    const requestsQuery = query(
      collection(db, 'leaveRequests'),
      where('sessionId', '==', sessionId),
    );

    return onSnapshot(
      requestsQuery,
      (snapshot) => {
        if (!active) return;

        const sessionRequests = new Map<
          string,
          LeaveRequestRecord
        >();

        snapshot.docs.forEach((item) => {
          const request = mapLeaveRequest(
            item.id,
            item.data() as Record<string, unknown>,
          );

          sessionRequests.set(item.id, request);
        });

        requestsBySession.set(sessionId, sessionRequests);
        readySessionIds.add(sessionId);

        emitRequests();
      },
      (error) => {
        if (!active) return;

        console.error(
          `Gagal mengambil pengajuan izin sesi ${sessionId}:`,
          error,
        );

        onError?.(error);
      },
    );
  });

  return () => {
    active = false;
    unsubscribers.forEach((unsubscribe) => unsubscribe());
  };
}

// Menerima atau menolak pengajuan izin.

export async function reviewLeaveRequest(
  requestId: string,
  status: 'diterima' | 'ditolak',
  reviewedBy: string,
): Promise<NotificationDispatchResult> {
  const trimmedRequestId = requestId.trim();
  const trimmedReviewedBy = reviewedBy.trim();

  if (!trimmedRequestId || !trimmedReviewedBy) {
    throw new Error('Data pemeriksaan izin tidak lengkap.');
  }

  const requestRef = doc(db, 'leaveRequests', trimmedRequestId);

  const target = await runTransaction(db, async (transaction) => {
    // Membaca pengajuan izin.
    const requestSnapshot = await transaction.get(requestRef);

    if (!requestSnapshot.exists()) {
      throw new Error('Pengajuan izin tidak ditemukan.');
    }

    const requestData = requestSnapshot.data();

    if (requestData.status !== 'menunggu') {
      throw new Error('Pengajuan izin sudah diproses.');
    }

    const uid = readString(requestData.uid);
    const sessionId = readString(requestData.sessionId);

    if (!uid || !sessionId) {
      throw new Error(
        'Identitas praktikan atau sesi pada pengajuan izin tidak valid.',
      );
    }

    // Membaca dokumen presensi dalam transaksi yang sama.
    const attendanceRef = doc(
      db,
      'sessions',
      sessionId,
      'attendance',
      uid,
    );

    const attendanceSnapshot = await transaction.get(attendanceRef);

    // Izin hanya boleh diterima jika Praktikan belum presensi.
    if (status === 'diterima' && attendanceSnapshot.exists()) {
      throw new Error(
        'Pengajuan izin tidak dapat diterima karena presensi Praktikan pada sesi ini sudah tercatat.',
      );
    }

    // Menyimpan keputusan Asprak.
    transaction.update(requestRef, {
      status,
      reviewedBy: trimmedReviewedBy,
      reviewedAt: serverTimestamp(),
    });

    return {
      uid,
      sessionId,
    };
  });

  // Keputusan sudah tersimpan.
  // Kegagalan notifikasi tidak membatalkan perubahan Firestore.
  return notifyLeaveDecision({
    uid: target.uid,
    sessionId: target.sessionId,
    decision: status,
  });
}
