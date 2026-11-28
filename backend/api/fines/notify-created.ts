import { FieldValue } from 'firebase-admin/firestore';

import { requireInternalKey } from '../../lib/auth';
import { fineFromSnapshot, formatRupiah, sessionLabel } from '../../lib/fines';
import { COLLECTIONS, db } from '../../lib/firebase';
import { handler, HttpError, jsonBody, sendJson } from '../../lib/http';
import { notifyUser } from '../../lib/notify';
import { isFineSettled } from '../../lib/payment-status';

/**
 * POST /api/fines/notify-created   (FR-36: notifikasi saat tagihan baru dibuat)
 * Header: X-Internal-Key: <INTERNAL_API_KEY>   (dipanggil server pembuat tagihan / P2)
 * Body:   { "fineId": "<id tagihan>" }
 *
 * Mengirim notifikasi ke pemilik tagihan tepat satu kali (`createdNotifiedAt` dicatat
 * dalam transaksi), jadi pemanggilan berulang tidak mengirim notifikasi ganda.
 */
export default handler('POST', async (req, res) => {
  requireInternalKey(req);
  const body = jsonBody(req);
  const fineId = typeof body.fineId === 'string' ? body.fineId.trim() : '';
  if (!fineId || fineId.includes('/')) throw new HttpError(400, 'invalid_fine', 'ID tagihan tidak valid.');

  const firestore = db();
  const fineRef = firestore.collection(COLLECTIONS.fines).doc(fineId);

  const fine = await firestore.runTransaction(async (tx) => {
    const snapshot = await tx.get(fineRef);
    const current = fineFromSnapshot(snapshot);
    if (!current) throw new HttpError(404, 'fine_not_found', 'Tagihan tidak ditemukan.');
    if (snapshot.get('createdNotifiedAt') || isFineSettled(current.status)) return null;
    tx.update(fineRef, { createdNotifiedAt: FieldValue.serverTimestamp() });
    return current;
  });

  if (!fine) {
    sendJson(res, 200, { ok: true, sent: false });
    return;
  }

  const label = await sessionLabel(firestore, fine.sessionId);
  await notifyUser(firestore, fine.userId, {
    type: 'fine_created',
    title: 'Tagihan denda baru',
    body: `Kamu terlambat presensi${label ? ` di ${label}` : ''}. Denda ${formatRupiah(fine.amount)} bisa dibayar dari halaman Tagihan.`,
    data: { fineId: fine.id },
  });
  sendJson(res, 200, { ok: true, sent: true });
});
