import { FieldValue, Timestamp } from 'firebase-admin/firestore';

import { requireUser } from '../../lib/auth';
import { paymentExpiryMinutes, paymentFinishUrl } from '../../lib/env';
import { fineFromSnapshot } from '../../lib/fines';
import { COLLECTIONS, db } from '../../lib/firebase';
import { handler, HttpError, jsonBody, sendJson } from '../../lib/http';
import { createSnapTransaction } from '../../lib/midtrans';
import { isFineSettled } from '../../lib/payment-status';

/**
 * POST /api/payments/create   (FR-32, FR-33, FR-39, NFR-05)
 * Header: Authorization: Bearer <Firebase ID token praktikan>
 * Body:   { "fineId": "<id tagihan>" }
 * Respon: { orderId, snapToken, redirectUrl, expiresAt, reused }
 *
 * - Hanya pemilik tagihan yang boleh membayar; nominal diambil dari Firestore.
 * - Transaksi pending yang belum kedaluwarsa dipakai ulang (tidak membuat order ganda).
 * - Tagihan gagal/kedaluwarsa dibayar ulang dengan order ID baru untuk fineId yang sama.
 */

/** Sisa waktu minimal agar transaksi pending lama masih layak dipakai ulang. */
const REUSE_MARGIN_MS = 2 * 60_000;

/** Order ID Midtrans: unik per percobaan bayar, hanya karakter yang diizinkan. */
function newOrderId(fineId: string): string {
  const safeFine = fineId.replace(/[^A-Za-z0-9_~.-]/g, '').slice(0, 24) || 'fine';
  return `SPK-${safeFine}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export default handler('POST', async (req, res) => {
  const uid = await requireUser(req);
  const body = jsonBody(req);
  const fineId = typeof body.fineId === 'string' ? body.fineId.trim() : '';
  // renew = Bayar Ulang: selalu buat order baru walau transaksi pending lama masih berlaku.
  const renew = body.renew === true;
  if (!fineId || fineId.includes('/')) {
    throw new HttpError(400, 'invalid_fine', 'ID tagihan tidak valid.');
  }

  const firestore = db();
  const fineRef = firestore.collection(COLLECTIONS.fines).doc(fineId);
  const fine = fineFromSnapshot(await fineRef.get());

  if (!fine || fine.userId !== uid) {
    // Tagihan orang lain diperlakukan sama dengan tidak ada (tidak membocorkan keberadaannya).
    throw new HttpError(404, 'fine_not_found', 'Tagihan tidak ditemukan.');
  }
  if (isFineSettled(fine.status)) {
    throw new HttpError(409, 'fine_settled', fine.status === 'paid' ? 'Tagihan sudah lunas.' : 'Tagihan sudah dibebaskan.');
  }
  if (!Number.isInteger(fine.amount) || fine.amount <= 0) {
    throw new HttpError(422, 'invalid_amount', 'Nominal tagihan tidak valid.');
  }

  // Pakai ulang transaksi pending yang masih berlaku.
  if (!renew && fine.status === 'pending' && fine.lastOrderId) {
    const previous = await firestore.collection(COLLECTIONS.payments).doc(fine.lastOrderId).get();
    const expiresAt = previous.get('expiresAt') as Timestamp | undefined;
    const snapToken = previous.get('snapToken') as string | undefined;
    const redirectUrl = previous.get('redirectUrl') as string | undefined;
    if (
      previous.get('status') === 'pending' &&
      snapToken &&
      redirectUrl &&
      expiresAt &&
      expiresAt.toMillis() - Date.now() > REUSE_MARGIN_MS
    ) {
      sendJson(res, 200, {
        orderId: previous.id,
        snapToken,
        redirectUrl,
        expiresAt: expiresAt.toDate().toISOString(),
        reused: true,
      });
      return;
    }
  }

  const user = (await firestore.collection(COLLECTIONS.users).doc(uid).get()).data() ?? {};
  const orderId = newOrderId(fineId);
  const expiryMinutes = paymentExpiryMinutes();
  const snap = await createSnapTransaction({
    orderId,
    grossAmount: fine.amount,
    itemId: fineId.slice(0, 50),
    itemName: 'Denda keterlambatan praktikum',
    customerName: typeof user.nama === 'string' ? user.nama : undefined,
    customerEmail: typeof user.email === 'string' ? user.email : undefined,
    expiryMinutes,
    finishUrl: paymentFinishUrl(),
  });
  const expiresAt = Timestamp.fromMillis(Date.now() + expiryMinutes * 60_000);

  // Catat transaksi & tandai tagihan pending, kecuali tagihan keburu lunas/dibebaskan.
  await firestore.runTransaction(async (tx) => {
    const current = fineFromSnapshot(await tx.get(fineRef));
    if (!current || isFineSettled(current.status)) {
      throw new HttpError(409, 'fine_settled', 'Status tagihan berubah. Muat ulang tagihan.');
    }
    tx.create(firestore.collection(COLLECTIONS.payments).doc(orderId), {
      orderId,
      fineId,
      userId: uid,
      sessionId: current.sessionId,
      grossAmount: current.amount,
      status: 'pending',
      midtransStatus: null,
      paymentType: null,
      transactionTime: null,
      snapToken: snap.token,
      redirectUrl: snap.redirectUrl,
      expiresAt,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.update(fineRef, {
      status: 'pending',
      lastOrderId: orderId,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  sendJson(res, 201, {
    orderId,
    snapToken: snap.token,
    redirectUrl: snap.redirectUrl,
    expiresAt: expiresAt.toDate().toISOString(),
    reused: false,
  });
});
