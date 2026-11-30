import * as WebBrowser from 'expo-web-browser';

import { auth } from '@/lib/firebase';

/**
 * Pembayaran tagihan lewat backend P3 (backend/ di repo ini, deploy di Vercel).
 * Aplikasi tidak pernah memegang server key Midtrans dan tidak mengirim nominal:
 * backend membaca nominal dari Firestore (FR-32, NFR-05).
 */

/** Halaman tujuan Snap setelah selesai; sama dengan PAYMENT_FINISH_URL di backend. */
export const PAYMENT_RETURN_URL = 'siprak://payments';

export class PaymentError extends Error {}

function apiBaseUrl(): string {
  const url = process.env.EXPO_PUBLIC_PAYMENT_API_URL?.trim().replace(/\/+$/, '') ?? '';
  if (!url) throw new PaymentError('Layanan pembayaran belum dikonfigurasi (EXPO_PUBLIC_PAYMENT_API_URL).');
  return url;
}

interface CheckoutSession {
  orderId: string;
  redirectUrl: string;
}

/** Meminta backend membuat (atau memakai ulang) transaksi Snap untuk satu tagihan. */
export async function createCheckout(fineId: string, renew = false): Promise<CheckoutSession> {
  const user = auth.currentUser;
  if (!user) throw new PaymentError('Sesi login berakhir. Silakan masuk lagi.');
  const token = await user.getIdToken();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/api/payments/create`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(renew ? { fineId, renew: true } : { fineId }),
      signal: controller.signal,
    });
  } catch {
    throw new PaymentError('Tidak dapat terhubung ke layanan pembayaran. Periksa koneksi lalu coba lagi.');
  } finally {
    clearTimeout(timer);
  }

  const data = (await response.json().catch(() => null)) as
    | { orderId?: string; redirectUrl?: string; message?: string }
    | null;
  if (!response.ok || !data?.redirectUrl || !data.orderId) {
    throw new PaymentError(data?.message ?? 'Pembayaran belum bisa dimulai. Coba lagi.');
  }
  return { orderId: data.orderId, redirectUrl: data.redirectUrl };
}

/**
 * Membuka halaman Snap Midtrans dan kembali ke aplikasi setelah selesai/ditutup (FR-33).
 * Hasil di browser tidak dipakai untuk status: status dibaca dari Firestore setelah
 * backend memverifikasi notifikasi Midtrans (FR-35).
 */
export async function payFine(fineId: string, renew = false): Promise<void> {
  const checkout = await createCheckout(fineId, renew);
  await WebBrowser.openAuthSessionAsync(checkout.redirectUrl, PAYMENT_RETURN_URL);
}
