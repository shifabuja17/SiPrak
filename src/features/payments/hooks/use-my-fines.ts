import { collection, onSnapshot, query, where, type DocumentData } from 'firebase/firestore';
import { useEffect, useState } from 'react';

import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase';

import {
  normalizeFineStatus,
  normalizePaymentStatus,
  type Fine,
  type Payment,
} from '../types';

function toDate(value: unknown): Date | null {
  if (value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  if (value instanceof Date) return value;
  return null;
}

function readString(data: DocumentData, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function readNumber(data: DocumentData, ...keys: string[]): number | null {
  for (const key of keys) {
    const value = typeof data[key] === 'number' ? data[key] : Number(data[key]);
    if (Number.isFinite(value)) return value;
  }
  return null;
}

/** "2026-11-24 13:07:56" dari Midtrans (WIB) -> Date. */
function fromMidtransTime(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/.exec(value);
  if (!match) return null;
  const date = new Date(`${match[1]}T${match[2]}+07:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function mapFine(id: string, data: DocumentData): Fine {
  return {
    id,
    sessionId: readString(data, 'sessionId', 'sesiId'),
    attendanceId: readString(data, 'attendanceId', 'presensiId'),
    amount: readNumber(data, 'nominal', 'amount', 'nominalDenda') ?? 0,
    status: normalizeFineStatus(data.status),
    lateMinutes: readNumber(data, 'lateMinutes', 'menitTerlambat'),
    attendedAt: toDate(data.attendedAt ?? data.waktuPresensi),
    createdAt: toDate(data.createdAt),
    paidAt: toDate(data.paidAt),
    lastOrderId: readString(data, 'lastOrderId'),
  };
}

function mapPayment(id: string, data: DocumentData): Payment {
  return {
    orderId: readString(data, 'orderId') ?? id,
    fineId: readString(data, 'fineId') ?? '',
    sessionId: readString(data, 'sessionId'),
    amount: readNumber(data, 'grossAmount', 'amount') ?? 0,
    status: normalizePaymentStatus(data.status),
    paymentType: readString(data, 'paymentType'),
    transactionAt: fromMidtransTime(data.transactionTime),
    createdAt: toDate(data.createdAt),
    paidAt: toDate(data.paidAt),
  };
}

function newest<T extends { createdAt: Date | null }>(a: T, b: T): number {
  return (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
}

export interface MyFinesResult {
  fines: Fine[];
  payments: Payment[];
  loading: boolean;
  error: string | null;
  /** Jumlah tagihan yang masih harus dibayar (untuk lencana di Beranda). */
  unpaidCount: number;
}

const PERMISSION_MESSAGE =
  'Tagihan belum bisa dibaca. Pastikan aturan Firestore untuk tagihan sudah dipasang.';

/**
 * Tagihan & riwayat pembayaran milik praktikan yang login, real-time (FR-31, FR-35,
 * FR-37). Data tersimpan di Firestore sehingga tetap ada setelah aplikasi dibuka ulang.
 */
export function useMyFines(): MyFinesResult {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const [fines, setFines] = useState<Fine[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [finesLoaded, setFinesLoaded] = useState(false);
  const [paymentsLoaded, setPaymentsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setFines([]);
    setPayments([]);
    setFinesLoaded(false);
    setPaymentsLoaded(false);
    setError(null);
    if (!uid) return undefined;

    const onError = (reason: { code?: string }) => {
      setError(reason.code === 'permission-denied' ? PERMISSION_MESSAGE : 'Gagal memuat tagihan. Periksa koneksi.');
      setFinesLoaded(true);
      setPaymentsLoaded(true);
    };

    const unsubscribeFines = onSnapshot(
      query(collection(db, 'fines'), where('userId', '==', uid)),
      (snapshot) => {
        setFines(snapshot.docs.map((doc) => mapFine(doc.id, doc.data())).sort(newest));
        setFinesLoaded(true);
      },
      onError,
    );
    const unsubscribePayments = onSnapshot(
      query(collection(db, 'payments'), where('userId', '==', uid)),
      (snapshot) => {
        setPayments(snapshot.docs.map((doc) => mapPayment(doc.id, doc.data())).sort(newest));
        setPaymentsLoaded(true);
      },
      onError,
    );
    return () => {
      unsubscribeFines();
      unsubscribePayments();
    };
  }, [uid]);

  return {
    fines,
    payments,
    loading: Boolean(uid) && !(finesLoaded && paymentsLoaded),
    error,
    unpaidCount: fines.filter((fine) => fine.status !== 'paid' && fine.status !== 'waived').length,
  };
}
