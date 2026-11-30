import { FieldValue } from 'firebase-admin/firestore';

import { midtransServerKey } from '../../lib/env';
import { fineFromSnapshot, formatRupiah, sessionLabel } from '../../lib/fines';
import { COLLECTIONS, db } from '../../lib/firebase';
import { handler, HttpError, jsonBody, sendJson } from '../../lib/http';
import { getTransactionStatus } from '../../lib/midtrans';
import { isValidNotificationSignature, parseGrossAmount } from '../../lib/midtrans-signature';
import { notifyUser, type PushMessage } from '../../lib/notify';
import {
  mapMidtransStatus,
  nextFineStatus,
  nextPaymentStatus,
  type FineStatus,
  type PaymentStatus,
} from '../../lib/payment-status';

/**
 * POST /api/midtrans/notification   (FR-34, FR-35, FR-36, NFR-05)
 * Diisi sebagai "Payment Notification URL" di Dashboard Midtrans Sandbox.
 *
 * 1. Signature notifikasi dicek (SHA512 order_id+status_code+gross_amount+ServerKey); bila tidak
 *    cocok hanya dicatat, karena langkah 2 yang menentukan.
 * 2. Status dipastikan ulang ke API Status Midtrans; isi notifikasi tidak dipercaya mentah.
 * 3. Payment & tagihan diperbarui dalam satu transaksi Firestore. Notifikasi berulang atau
 *    tidak berurutan aman (idempoten): status tidak pernah mundur, dan status yang sama
 *    tidak menulis atau mengirim notifikasi lagi.
 * 4. Push notification dikirim hanya saat status benar-benar berubah.
 *
 * Respon 2xx = Midtrans berhenti mengirim ulang. Notifikasi yang bukan milik SiPrak tetap
 * dijawab 200 agar tidak diulang.
 */

interface Outcome {
  ignored?: string;
  userId?: string;
  fineId?: string;
  sessionId?: string | null;
  amount?: number;
  payment?: PaymentStatus;
  paymentChanged?: boolean;
  fineChanged?: FineStatus | null;
  firstPendingNotice?: boolean;
  paymentType?: string | null;
}

export default handler('POST', async (req, res) => {
  const notification = jsonBody(req);
  const serverKey = midtransServerKey();

  const orderId = typeof notification.order_id === 'string' ? notification.order_id : '';
  if (!orderId) {
    throw new HttpError(400, 'invalid_notification', 'order_id tidak ada.');
  }
  // Signature yang tidak cocok tidak langsung ditolak: isi notifikasi memang tidak pernah
  // dipakai, status resmi selalu diambil dari API Status Midtrans di bawah (pakai server key
  // kita). Jadi notifikasi palsu paling jauh hanya memicu pengecekan ulang.
  if (!isValidNotificationSignature(notification, serverKey)) {
    console.warn('[siprak-payment] signature mismatch, verifying via status API', orderId);
  }

  // Konfirmasi ke Midtrans: status resmi transaksi ini.
  const verified = await getTransactionStatus(orderId);
  if (verified.status_code === '404' || verified.order_id !== orderId) {
    sendJson(res, 200, { ok: true, ignored: 'unknown_transaction' });
    return;
  }
  const incoming = mapMidtransStatus(verified.transaction_status, verified.fraud_status);
  if (!incoming) {
    sendJson(res, 200, { ok: true, ignored: `unhandled_status:${verified.transaction_status}` });
    return;
  }

  const firestore = db();
  const paymentRef = firestore.collection(COLLECTIONS.payments).doc(orderId);

  const outcome = await firestore.runTransaction<Outcome>(async (tx) => {
    const paymentSnap = await tx.get(paymentRef);
    if (!paymentSnap.exists) return { ignored: 'unknown_order' };

    const fineId = paymentSnap.get('fineId') as string;
    const expectedAmount = paymentSnap.get('grossAmount') as number;
    if (parseGrossAmount(verified.gross_amount) !== expectedAmount) {
      console.error('[siprak-payment] amount mismatch', orderId, verified.gross_amount, expectedAmount);
      return { ignored: 'amount_mismatch' };
    }

    const fineRef = firestore.collection(COLLECTIONS.fines).doc(fineId);
    const fine = fineFromSnapshot(await tx.get(fineRef));

    const currentPayment = paymentSnap.get('status') as PaymentStatus;
    const previousRaw = (paymentSnap.get('midtransStatus') as string | null) ?? null;
    const payment = nextPaymentStatus(currentPayment, incoming);
    const rawChanged = previousRaw !== verified.transaction_status;
    const fineChanged = fine && payment ? nextFineStatus(fine, orderId, payment) : null;

    if (payment || rawChanged) {
      tx.update(paymentRef, {
        ...(payment ? { status: payment } : {}),
        midtransStatus: verified.transaction_status ?? null,
        fraudStatus: verified.fraud_status ?? null,
        paymentType: verified.payment_type ?? null,
        transactionId: verified.transaction_id ?? null,
        transactionTime: verified.transaction_time ?? null,
        ...(payment === 'success' ? { paidAt: FieldValue.serverTimestamp() } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    if (fine && fineChanged) {
      tx.update(fineRef, {
        status: fineChanged,
        ...(fineChanged === 'paid' ? { paidAt: FieldValue.serverTimestamp(), paidOrderId: orderId } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    return {
      userId: paymentSnap.get('userId') as string,
      fineId,
      sessionId: (paymentSnap.get('sessionId') as string | null) ?? null,
      amount: expectedAmount,
      payment: payment ?? currentPayment,
      paymentChanged: Boolean(payment),
      fineChanged,
      // Notifikasi "pending" pertama = pelanggan memilih metode yang perlu diselesaikan (mis. VA).
      firstPendingNotice: incoming === 'pending' && previousRaw === null && rawChanged,
      paymentType: verified.payment_type ?? null,
    };
  });

  if (outcome.ignored) {
    sendJson(res, 200, { ok: true, ignored: outcome.ignored });
    return;
  }

  const message = await buildMessage(outcome);
  if (message && outcome.userId) await notifyUser(firestore, outcome.userId, message);

  sendJson(res, 200, { ok: true, status: outcome.payment });
});

async function buildMessage(outcome: Outcome): Promise<PushMessage | null> {
  const label = await sessionLabel(db(), outcome.sessionId ?? null);
  const what = `Denda ${formatRupiah(outcome.amount ?? 0)}${label ? ` untuk ${label}` : ''}`;
  const data = { fineId: outcome.fineId ?? '' };

  if (outcome.paymentChanged && outcome.payment === 'success') {
    return { type: 'payment_success', title: 'Pembayaran berhasil', body: `${what} sudah lunas.`, data };
  }
  if (outcome.fineChanged === 'failed') {
    return {
      type: 'payment_failed',
      title: 'Pembayaran gagal',
      body: `${what} belum terbayar. Silakan bayar ulang dari halaman Tagihan.`,
      data,
    };
  }
  if (outcome.fineChanged === 'expired') {
    return {
      type: 'payment_expired',
      title: 'Pembayaran kedaluwarsa',
      body: `Batas waktu pembayaran ${what.charAt(0).toLowerCase()}${what.slice(1)} habis. Silakan bayar ulang.`,
      data,
    };
  }
  if (outcome.firstPendingNotice && outcome.payment === 'pending') {
    return {
      type: 'payment_pending',
      title: 'Selesaikan pembayaran',
      body: `${what} menunggu pembayaran${outcome.paymentType ? ` (${outcome.paymentType.replace(/_/g, ' ')})` : ''}.`,
      data,
    };
  }
  return null;
}
