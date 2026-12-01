import { midtransApiBaseUrl, midtransServerKey, midtransSnapUrl } from './env';
import { HttpError } from './http';

const REQUEST_TIMEOUT_MS = 10_000;

function authHeader(): string {
  // Basic auth: username = server key, password kosong.
  return `Basic ${Buffer.from(`${midtransServerKey()}:`).toString('base64')}`;
}

async function midtransFetch(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: authHeader(),
        ...(init.headers ?? {}),
      },
      signal: controller.signal,
    });
  } catch {
    throw new HttpError(502, 'midtrans_unreachable', 'Layanan pembayaran tidak dapat dihubungi. Coba lagi.');
  } finally {
    clearTimeout(timer);
  }
}

export interface SnapTransactionInput {
  orderId: string;
  grossAmount: number;
  itemId: string;
  itemName: string;
  customerName?: string;
  customerEmail?: string;
  expiryMinutes: number;
  finishUrl: string;
}

export interface SnapTransaction {
  token: string;
  redirectUrl: string;
}

/** Membuat transaksi Snap. Nominal selalu dari Firestore, bukan dari klien (FR-32). */
export async function createSnapTransaction(input: SnapTransactionInput): Promise<SnapTransaction> {
  const response = await midtransFetch(midtransSnapUrl(), {
    method: 'POST',
    body: JSON.stringify({
      transaction_details: { order_id: input.orderId, gross_amount: input.grossAmount },
      item_details: [
        { id: input.itemId, price: input.grossAmount, quantity: 1, name: input.itemName.slice(0, 50) },
      ],
      customer_details: {
        first_name: input.customerName?.slice(0, 255) || 'Praktikan',
        ...(input.customerEmail ? { email: input.customerEmail } : {}),
      },
      expiry: { unit: 'minute', duration: input.expiryMinutes },
      callbacks: { finish: input.finishUrl },
    }),
  });

  const raw = await response.text().catch(() => '');
  let data: { token?: string; redirect_url?: string; error_messages?: string[] } | null = null;
  try {
    data = JSON.parse(raw);
  } catch {
    data = null;
  }

  if (!response.ok || !data?.token || !data.redirect_url) {
    console.error('[siprak-payment] snap create failed', {
      status: response.status,
      body: raw.slice(0, 400),
    });
    throw new HttpError(502, 'midtrans_error', 'Gagal membuat transaksi pembayaran. Coba lagi.');
  }
  return { token: data.token, redirectUrl: data.redirect_url };
}

export interface MidtransStatus {
  status_code?: string;
  transaction_status?: string;
  fraud_status?: string;
  gross_amount?: string;
  order_id?: string;
  payment_type?: string;
  transaction_time?: string;
  transaction_id?: string;
}

/**
 * Status transaksi langsung dari API Midtrans. Dipakai webhook untuk memastikan ulang
 * isi notifikasi sebelum Firestore diubah (FR-34, NFR-05).
 */
export async function getTransactionStatus(orderId: string): Promise<MidtransStatus> {
  const response = await midtransFetch(
    `${midtransApiBaseUrl()}/v2/${encodeURIComponent(orderId)}/status`,
    { method: 'GET' },
  );
  const data = (await response.json().catch(() => null)) as MidtransStatus | null;
  if (!data) throw new HttpError(502, 'midtrans_error', 'Status transaksi tidak dapat dibaca.');
  return data;
}
