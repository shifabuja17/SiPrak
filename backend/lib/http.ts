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
 * Membungkus handler: menolak method lain, mengubah HttpError menjadi respons JSON,
 * dan menyembunyikan detail galat tak terduga dari klien (tetap tercatat di log Vercel).
 */
export function handler(
  method: 'POST',
  fn: (req: VercelRequest, res: VercelResponse) => Promise<void>,
) {
  return async (req: VercelRequest, res: VercelResponse) => {
    if (req.method !== method) {
      res.setHeader('Allow', method);
      sendJson(res, 405, { error: 'method_not_allowed', message: `Gunakan ${method}.` });
      return;
    }
    try {
      await fn(req, res);
    } catch (error) {
      if (error instanceof HttpError) {
        sendJson(res, error.status, { error: error.code, message: error.message });
        return;
      }
      console.error('[siprak-payment] unexpected error', error);
      sendJson(res, 500, { error: 'internal_error', message: 'Terjadi kesalahan pada server pembayaran.' });
    }
  };
}

/** Body JSON sebagai objek (Vercel sudah mem-parse bila Content-Type JSON). */
export function jsonBody(req: VercelRequest): Record<string, unknown> {
  const body: unknown = typeof req.body === 'string' ? safeParse(req.body) : req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'invalid_body', 'Body harus berupa objek JSON.');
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
