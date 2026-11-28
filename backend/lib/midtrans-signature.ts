import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Signature notifikasi Midtrans:
 *   SHA512(order_id + status_code + gross_amount + ServerKey), heksadesimal.
 * `gross_amount` dipakai persis seperti yang dikirim Midtrans (mis. "5000.00").
 */
export function notificationSignature(
  orderId: string,
  statusCode: string,
  grossAmount: string,
  serverKey: string,
): string {
  return createHash('sha512').update(`${orderId}${statusCode}${grossAmount}${serverKey}`).digest('hex');
}

/** Membandingkan signature tanpa kebocoran waktu (timing-safe). */
export function isValidNotificationSignature(
  notification: {
    order_id?: unknown;
    status_code?: unknown;
    gross_amount?: unknown;
    signature_key?: unknown;
  },
  serverKey: string,
): boolean {
  const { order_id, status_code, gross_amount, signature_key } = notification;
  if (
    typeof order_id !== 'string' ||
    typeof status_code !== 'string' ||
    typeof gross_amount !== 'string' ||
    typeof signature_key !== 'string' ||
    serverKey.length === 0
  ) {
    return false;
  }
  const expected = Buffer.from(notificationSignature(order_id, status_code, gross_amount, serverKey), 'utf8');
  const received = Buffer.from(signature_key.toLowerCase(), 'utf8');
  return expected.length === received.length && timingSafeEqual(expected, received);
}

/** "5000.00" / "5000" -> 5000; nilai tidak valid -> NaN. */
export function parseGrossAmount(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return Number.NaN;
  return Number.parseFloat(value);
}
