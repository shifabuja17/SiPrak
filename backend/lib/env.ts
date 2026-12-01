/**
 * Konfigurasi dari variabel lingkungan Vercel. Secret (server key Midtrans, service
 * account Firebase) hanya ada di sini, tidak pernah di aplikasi atau repositori (NFR-05).
 */

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Variabel lingkungan ${name} belum diisi.`);
  return value;
}

export function midtransServerKey(): string {
  return required('MIDTRANS_SERVER_KEY');
}

export function midtransIsProduction(): boolean {
  return process.env.MIDTRANS_IS_PRODUCTION?.trim().toLowerCase() === 'true';
}

export function midtransSnapUrl(): string {
  return midtransIsProduction()
    ? 'https://app.midtrans.com/snap/v1/transactions'
    : 'https://app.sandbox.midtrans.com/snap/v1/transactions';
}

export function midtransApiBaseUrl(): string {
  return midtransIsProduction() ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com';
}

export function firebaseServiceAccount(): Record<string, unknown> {
  const raw = required('FIREBASE_SERVICE_ACCOUNT_BASE64');
  try {
    return JSON.parse(Buffer.from(raw, 'base64').toString('utf8')) as Record<string, unknown>;
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_BASE64 bukan JSON service account yang di-encode base64.');
  }
}

/** Lama transaksi Snap boleh dibayar sebelum kedaluwarsa (menit). Default 60. */
export function paymentExpiryMinutes(): number {
  const value = Number.parseInt(process.env.PAYMENT_EXPIRY_MINUTES ?? '', 10);
  return Number.isFinite(value) && value > 0 ? value : 60;
}

/** Halaman tujuan setelah pembayaran selesai (deep link aplikasi). */
export function paymentFinishUrl(): string {
  return process.env.PAYMENT_FINISH_URL?.trim() || 'siprak://payments';
}

/** Kunci untuk pemanggilan antar-server; kosong = endpoint internal ditolak. */
export function internalApiKey(): string | null {
  return process.env.INTERNAL_API_KEY?.trim() || null;
}

export function expoAccessToken(): string | null {
  return process.env.EXPO_ACCESS_TOKEN?.trim() || null;
}
