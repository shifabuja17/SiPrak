/**
 * Tagihan denda (`fines`, dibuat P2) dan transaksi pembayaran (`payments`, ditulis backend
 * P3). Aplikasi hanya MEMBACA keduanya; status hanya diubah backend setelah verifikasi
 * Midtrans (FR-35).
 */

export type FineStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'expired' | 'waived';
export type PaymentStatus = 'pending' | 'success' | 'failed' | 'expired';

export interface Fine {
  id: string;
  sessionId: string | null;
  attendanceId: string | null;
  amount: number;
  status: FineStatus;
  /** Menit keterlambatan bila disimpan P2 (opsional). */
  lateMinutes: number | null;
  /** Waktu presensi yang terlambat bila disimpan P2 (opsional). */
  attendedAt: Date | null;
  createdAt: Date | null;
  paidAt: Date | null;
  lastOrderId: string | null;
}

export interface Payment {
  orderId: string;
  fineId: string;
  sessionId: string | null;
  amount: number;
  status: PaymentStatus;
  paymentType: string | null;
  /** Waktu transaksi dari Midtrans, sudah berupa Date (WIB). */
  transactionAt: Date | null;
  createdAt: Date | null;
  paidAt: Date | null;
}

const FINE_STATUS_ALIASES: Record<string, FineStatus> = {
  unpaid: 'unpaid',
  belum_dibayar: 'unpaid',
  'belum dibayar': 'unpaid',
  pending: 'pending',
  menunggu: 'pending',
  paid: 'paid',
  success: 'paid',
  lunas: 'paid',
  failed: 'failed',
  gagal: 'failed',
  expired: 'expired',
  kedaluwarsa: 'expired',
  waived: 'waived',
  dibebaskan: 'waived',
};

/** Sama dengan normalisasi di backend (backend/lib/payment-status.ts). */
export function normalizeFineStatus(raw: unknown): FineStatus {
  if (typeof raw !== 'string') return 'unpaid';
  return FINE_STATUS_ALIASES[raw.trim().toLowerCase()] ?? 'unpaid';
}

export function normalizePaymentStatus(raw: unknown): PaymentStatus {
  return raw === 'success' || raw === 'failed' || raw === 'expired' ? raw : 'pending';
}

/** Tagihan yang masih bisa dibayar (FR-39: gagal/kedaluwarsa dibayar ulang). */
export function isFinePayable(status: FineStatus): boolean {
  return status === 'unpaid' || status === 'pending' || status === 'failed' || status === 'expired';
}
