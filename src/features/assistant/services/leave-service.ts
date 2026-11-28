import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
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

// Menerima atau menolak pengajuan izin.
export async function reviewLeaveRequest(
  requestId: string,
  status: 'diterima' | 'ditolak',
  reviewedBy: string,
): Promise<NotificationDispatchResult> {
  const requestRef = doc(db, 'leaveRequests', requestId);

  const target = await runTransaction(db, async (transaction) => {
    const requestSnapshot = await transaction.get(requestRef);

    if (!requestSnapshot.exists()) {
      throw new Error('Pengajuan izin tidak ditemukan.');
    }

    if (requestSnapshot.data().status !== 'menunggu') {
      throw new Error('Pengajuan izin sudah diproses.');
    }

    transaction.update(requestRef, {
      status,
      reviewedBy,
      reviewedAt: serverTimestamp(),
    });

    return {
      uid: String(requestSnapshot.data().uid ?? ''),
      sessionId: String(requestSnapshot.data().sessionId ?? ''),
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
