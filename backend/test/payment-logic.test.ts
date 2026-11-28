import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';

import {
  isValidNotificationSignature,
  notificationSignature,
  parseGrossAmount,
} from '../lib/midtrans-signature';
import {
  mapMidtransStatus,
  nextFineStatus,
  nextPaymentStatus,
  normalizeFineStatus,
} from '../lib/payment-status';

const KEY = 'SB-Mid-server-TEST';

test('signature = SHA512(order_id + status_code + gross_amount + server key)', () => {
  const expected = createHash('sha512').update('SPK-abc-1' + '200' + '5000.00' + KEY).digest('hex');
  assert.equal(notificationSignature('SPK-abc-1', '200', '5000.00', KEY), expected);
});

test('valid signature diterima, yang diubah ditolak', () => {
  const base = { order_id: 'SPK-abc-1', status_code: '200', gross_amount: '5000.00' };
  const signature_key = notificationSignature(base.order_id, base.status_code, base.gross_amount, KEY);
  assert.equal(isValidNotificationSignature({ ...base, signature_key }, KEY), true);
  assert.equal(isValidNotificationSignature({ ...base, signature_key: signature_key.toUpperCase() }, KEY), true);
  // nominal dimanipulasi
  assert.equal(isValidNotificationSignature({ ...base, gross_amount: '1.00', signature_key }, KEY), false);
  // key berbeda
  assert.equal(isValidNotificationSignature({ ...base, signature_key }, 'SB-Mid-server-OTHER'), false);
  // field hilang / tipe salah
  assert.equal(isValidNotificationSignature({ order_id: 'x', status_code: 200, gross_amount: '1', signature_key }, KEY), false);
  assert.equal(isValidNotificationSignature({ ...base, signature_key }, ''), false);
});

test('gross_amount string Midtrans dibaca sebagai angka', () => {
  assert.equal(parseGrossAmount('5000.00'), 5000);
  assert.equal(parseGrossAmount(5000), 5000);
  assert.ok(Number.isNaN(parseGrossAmount(undefined)));
});

test('status Midtrans dipetakan ke status pembayaran', () => {
  assert.equal(mapMidtransStatus('settlement'), 'success');
  assert.equal(mapMidtransStatus('capture', 'accept'), 'success');
  assert.equal(mapMidtransStatus('capture', 'challenge'), 'pending');
  assert.equal(mapMidtransStatus('capture', 'deny'), 'failed');
  assert.equal(mapMidtransStatus('pending'), 'pending');
  assert.equal(mapMidtransStatus('deny'), 'failed');
  assert.equal(mapMidtransStatus('cancel'), 'failed');
  assert.equal(mapMidtransStatus('failure'), 'failed');
  assert.equal(mapMidtransStatus('expire'), 'expired');
  assert.equal(mapMidtransStatus('refund'), null);
  assert.equal(mapMidtransStatus(undefined), null);
});

test('status pembayaran tidak mundur (notifikasi berulang/terlambat aman)', () => {
  assert.equal(nextPaymentStatus('pending', 'success'), 'success');
  assert.equal(nextPaymentStatus('pending', 'pending'), null);
  assert.equal(nextPaymentStatus('success', 'success'), null);
  assert.equal(nextPaymentStatus('success', 'expired'), null);
  assert.equal(nextPaymentStatus('expired', 'pending'), null);
  assert.equal(nextPaymentStatus('failed', 'success'), 'success');
});

test('status tagihan mengikuti order terakhir; sukses dari order mana pun melunasi', () => {
  const pending = { status: 'pending' as const, lastOrderId: 'B' };
  assert.equal(nextFineStatus(pending, 'B', 'success'), 'paid');
  assert.equal(nextFineStatus(pending, 'A', 'success'), 'paid');
  assert.equal(nextFineStatus(pending, 'A', 'expired'), null); // order lama tidak menimpa bayar ulang
  assert.equal(nextFineStatus(pending, 'B', 'expired'), 'expired');
  assert.equal(nextFineStatus(pending, 'B', 'pending'), null);
  assert.equal(nextFineStatus({ status: 'paid', lastOrderId: 'B' }, 'B', 'failed'), null);
  assert.equal(nextFineStatus({ status: 'waived', lastOrderId: 'B' }, 'B', 'success'), null);
});

test('status tagihan dari P2 dinormalisasi', () => {
  assert.equal(normalizeFineStatus('belum_dibayar'), 'unpaid');
  assert.equal(normalizeFineStatus('LUNAS'), 'paid');
  assert.equal(normalizeFineStatus('dibebaskan'), 'waived');
  assert.equal(normalizeFineStatus(undefined), 'unpaid');
});
