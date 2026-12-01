
import type { VercelRequest, VercelResponse } from '@vercel/node';

/** Galat yang aman ditampilkan ke klien, dengan status HTTP-nya. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function sendJson(res: VercelResponse, status: number, body: unknown) {
  res.status(status).setHeader('Cache-Control', 'no-store').json(body);
}

/**
 * Mengatur CORS untuk aplikasi lokal.
 * Origin yang diizinkan diambil dari SCHEDULE_ALLOWED_ORIGINS.
 */
function applyCors(req: VercelRequest, res: VercelResponse): boolean {
  const origin = req.headers.origin;

  res.setHeader('Vary', 'Origin');

  // Request dari aplikasi native atau curl tidak membutuhkan CORS.
  if (typeof origin !== 'string') {
    return true;
  }

  const allowedOrigins = (
    process.env.SCHEDULE_ALLOWED_ORIGINS ?? ''
  )
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  if (!allowedOrigins.includes(origin)) {
    return false;
  }

  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Authorization, Content-Type',
  );
  res.setHeader('Access-Control-Max-Age', '600');

  return true;
}

/**
 * Membungkus handler:
 * - Menangani CORS preflight OPTIONS.
 * - Menolak origin yang tidak diizinkan.
 * - Menolak method selain POST.
 * - Mengubah HttpError menjadi respons JSON.
 * - Menyembunyikan detail galat tak terduga dari klien
 *   (tetap tercatat di log Vercel).
 */
export function handler(
  method: 'POST',
  fn: (req: VercelRequest, res: VercelResponse) => Promise<void>,
  unexpectedMessage = 'Terjadi kesalahan pada server.',
) {
  return async (req: VercelRequest, res: VercelResponse) => {
    const corsAllowed = applyCors(req, res);
    const origin = req.headers.origin;

    // Menolak origin yang tidak masuk daftar izin.
    if (typeof origin === 'string' && !corsAllowed) {
      sendJson(res, 403, {
        error: 'cors_forbidden',
        message: 'Origin tidak diizinkan.',
      });
      return;
    }

    // Browser mengirim OPTIONS sebelum request POST.
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    if (req.method !== method) {
      res.setHeader('Allow', `${method}, OPTIONS`);
      sendJson(res, 405, {
        error: 'method_not_allowed',
        message: `Gunakan ${method}.`,
      });
      return;
    }

    try {
      await fn(req, res);
    } catch (error) {
      if (error instanceof HttpError) {
        sendJson(res, error.status, {
          error: error.code,
          message: error.message,
        });
        return;
      }

      console.error('[siprak-backend] unexpected error', error);

      sendJson(res, 500, {
        error: 'internal_error',
        message: unexpectedMessage,
      });
    }
  };
}

/** Body JSON sebagai objek (Vercel sudah mem-parse bila Content-Type JSON). */
export function jsonBody(req: VercelRequest): Record<string, unknown> {
  const body: unknown =
    typeof req.body === 'string' ? safeParse(req.body) : req.body;

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(
      400,
      'invalid_body',
      'Body harus berupa objek JSON.',
    );
  }

  return body as Record<string, unknown>;
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function bearerToken(req: VercelRequest): string | null {
  const header = req.headers.authorization;

  if (typeof header !== 'string') return null;

  const match = /^Bearer\s+(.+)$/i.exec(header.trim());

  return match ? match[1].trim() : null;
}
