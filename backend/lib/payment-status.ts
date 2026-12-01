/**
 * Aturan status tagihan & pembayaran (fungsi murni, tanpa Firestore/jaringan, mudah diuji).
 *
 * Status tagihan (koleksi `fines`, dibuat P2):
 *   unpaid -> pending -> paid, atau failed/expired (boleh dibayar ulang), atau waived (izin diterima).
 * Status pembayaran (koleksi `payments`, milik P3; satu dokumen per order_id Midtrans):
 *   pending -> success | failed | expired.
 */

export type FineStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'expired' | 'waived';
export type PaymentStatus = 'pending' | 'success' | 'failed' | 'expired';

/** Ejaan status tagihan yang mungkin dipakai di Firestore (Indonesia/Inggris) -> status baku. */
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

/** Status tagihan baku; status kosong/tak dikenal dianggap belum dibayar. */
export function normalizeFineStatus(raw: unknown): FineStatus {
  if (typeof raw !== 'string') return 'unpaid';
  return FINE_STATUS_ALIASES[raw.trim().toLowerCase()] ?? 'unpaid';
}

/** Tagihan yang sudah lunas atau dibebaskan tidak bisa dibayar lagi. */
export function isFineSettled(status: FineStatus): boolean {
  return status === 'paid' || status === 'waived';
}

/**
 * Status Midtrans (`transaction_status` + `fraud_status`) -> status pembayaran SiPrak.
 * `null` = status yang tidak diproses di Sprint 4 (refund, chargeback, authorize).
 */
export function mapMidtransStatus(
  transactionStatus: string | undefined,
  fraudStatus?: string,
): PaymentStatus | null {
  switch (transactionStatus) {
    case 'capture':
      if (fraudStatus === 'deny') return 'failed';
      if (fraudStatus === 'challenge') return 'pending';
      return 'success';
    case 'settlement':
      return 'success';
    case 'pending':
      return 'pending';
    case 'deny':
    case 'cancel':
    case 'failure':
      return 'failed';
    case 'expire':
      return 'expired';
    default:
      return null;
  }
}

/**
 * Status pembayaran berikutnya, atau `null` bila tidak berubah. Notifikasi Midtrans bisa
 * datang berulang atau tidak berurutan, jadi status tidak boleh mundur:
 * - success bersifat final;
 * - failed/expired tidak kembali ke pending (notifikasi lama yang terlambat).
 */
export function nextPaymentStatus(current: PaymentStatus, incoming: PaymentStatus): PaymentStatus | null {
  if (current === incoming) return null;
  if (current === 'success') return null;
  if ((current === 'failed' || current === 'expired') && incoming === 'pending') return null;
  return incoming;
}

/**
 * Status tagihan berikutnya akibat perubahan sebuah pembayaran, atau `null` bila tidak berubah.
 * - Tagihan lunas/dibebaskan tidak berubah lagi.
 * - Pembayaran sukses dari order mana pun melunasi tagihan (uang sudah diterima).
 * - Status lain hanya berlaku untuk order terakhir tagihan itu; order lama yang gagal
 *   tidak menimpa percobaan bayar ulang yang lebih baru.
 */
export function nextFineStatus(
  fine: { status: FineStatus; lastOrderId?: string | null },
  orderId: string,
  payment: PaymentStatus,
): FineStatus | null {
  if (isFineSettled(fine.status)) return null;
  const target: FineStatus = payment === 'success' ? 'paid' : payment;
  if (payment !== 'success' && fine.lastOrderId !== orderId) return null;
  return target === fine.status ? null : target;
}
