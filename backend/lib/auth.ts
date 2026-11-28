import { timingSafeEqual } from 'node:crypto';

import type { VercelRequest } from '@vercel/node';

import { internalApiKey } from './env';
import { adminAuth } from './firebase';
import { bearerToken, HttpError } from './http';

/** UID pengguna dari Firebase ID token di header `Authorization: Bearer <token>`. */
export async function requireUser(req: VercelRequest): Promise<string> {
  const token = bearerToken(req);
  if (!token) throw new HttpError(401, 'unauthenticated', 'Sesi login tidak ditemukan.');
  try {
    const decoded = await adminAuth().verifyIdToken(token);
    return decoded.uid;
  } catch {
    throw new HttpError(401, 'unauthenticated', 'Sesi login tidak valid atau sudah berakhir.');
  }
}

/** Pemanggilan antar-server memakai header `X-Internal-Key`. */
export function requireInternalKey(req: VercelRequest) {
  const expected = internalApiKey();
  const given = req.headers['x-internal-key'];
  if (!expected || typeof given !== 'string') {
    throw new HttpError(401, 'unauthenticated', 'Kunci internal tidak valid.');
  }
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new HttpError(401, 'unauthenticated', 'Kunci internal tidak valid.');
  }
}
