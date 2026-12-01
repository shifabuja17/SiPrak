import type { DocumentData, DocumentSnapshot, Firestore } from 'firebase-admin/firestore';

import { COLLECTIONS } from './firebase';
import { normalizeFineStatus, type FineStatus } from './payment-status';

/**
 * Tagihan denda (`fines/{fineId}`), dibuat P2 dengan ID turunan presensi.
 * Field mengikuti SRS Sprint 4; ejaan alternatif yang umum ikut dibaca agar tidak
 * bergantung pada satu penamaan.
 */
export interface Fine {
  id: string;
  userId: string;
  sessionId: string | null;
  attendanceId: string | null;
  amount: number;
  status: FineStatus;
  lastOrderId: string | null;
}

function readString(data: DocumentData, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function readAmount(data: DocumentData): number {
  for (const key of ['nominal', 'amount', 'nominalDenda']) {
    const value = data[key];
    const parsed = typeof value === 'number' ? value : Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Number.NaN;
}

export function fineFromSnapshot(snapshot: DocumentSnapshot): Fine | null {
  const data = snapshot.data();
  if (!snapshot.exists || !data) return null;
  return {
    id: snapshot.id,
    userId: readString(data, 'userId', 'praktikanId', 'uid') ?? '',
    sessionId: readString(data, 'sessionId', 'sesiId'),
    attendanceId: readString(data, 'attendanceId', 'presensiId'),
    amount: readAmount(data),
    status: normalizeFineStatus(data.status),
    lastOrderId: readString(data, 'lastOrderId'),
  };
}

/** "Sistem Operasi E2 · Pertemuan 5" untuk teks notifikasi; null bila sesi tak terbaca. */
export async function sessionLabel(db: Firestore, sessionId: string | null): Promise<string | null> {
  if (!sessionId) return null;
  try {
    const snapshot = await db.collection(COLLECTIONS.sessions).doc(sessionId).get();
    const data = snapshot.data();
    if (!data) return null;
    const name = readString(data, 'practicumName', 'className');
    const module = readString(data, 'moduleTitle', 'topic', 'title');
    return [name?.replace(/^praktikum\s+/i, ''), module].filter(Boolean).join(' · ') || null;
  } catch {
    return null;
  }
}

/** Rp5.000 */
export function formatRupiah(amount: number): string {
  return `Rp${Math.round(amount).toLocaleString('id-ID')}`;
}
