import * as Crypto from 'expo-crypto';
import { doc, onSnapshot, serverTimestamp, setDoc, type Transaction } from 'firebase/firestore';

import { db } from '@/lib/firebase';

/**
 * QR presensi: Asprak menampilkan QR berisi token acak milik sesi, Praktikan memindainya.
 *
 * Token disimpan di `sessions/{sessionId}/private/qr` yang hanya bisa dibaca Asprak lab
 * tersebut dan Aslab (lihat firestore.rules), sehingga Praktikan tidak bisa mengambil token
 * langsung dari Firestore. Aturan presensi mencocokkan token yang dikirim Praktikan dengan
 * dokumen ini, ditambah syarat sesi dibuka dan lokasi di dalam radius.
 */

const QR_PREFIX = 'SIPRAK-PRESENSI';
const QR_VERSION = 'v1';

export interface SessionQr {
  token: string;
  createdAt: Date | null;
}

export function qrDocRef(sessionId: string) {
  return doc(db, 'sessions', sessionId, 'private', 'qr');
}

/** Token acak 32 karakter heksadesimal. */
export function generateQrToken(): string {
  return Crypto.randomUUID().replace(/-/g, '');
}

/** Isi QR: `SIPRAK-PRESENSI:v1:{sessionId}:{token}`. */
export function buildQrPayload(sessionId: string, token: string): string {
  return `${QR_PREFIX}:${QR_VERSION}:${sessionId}:${token}`;
}

/** Membaca isi QR; null bila bukan QR presensi SiPrak. */
export function parseQrPayload(raw: string): { sessionId: string; token: string } | null {
  const parts = raw.trim().split(':');
  if (parts.length !== 4 || parts[0] !== QR_PREFIX || parts[1] !== QR_VERSION) return null;
  const [, , sessionId, token] = parts;
  if (!sessionId || !/^[0-9a-f]{32}$/i.test(token)) return null;
  return { sessionId, token };
}

/** Menulis token baru di dalam transaksi pembukaan sesi. */
export function setQrTokenInTransaction(transaction: Transaction, sessionId: string): void {
  transaction.set(qrDocRef(sessionId), {
    token: generateQrToken(),
    createdAt: serverTimestamp(),
  });
}

/** Membuat ulang token (QR lama otomatis tidak berlaku). */
export async function rotateSessionQr(sessionId: string): Promise<void> {
  await setDoc(qrDocRef(sessionId), {
    token: generateQrToken(),
    createdAt: serverTimestamp(),
  });
}

/** Memantau token QR sesi (khusus Asprak/Aslab). `null` bila belum ada token. */
export function subscribeSessionQr(
  sessionId: string,
  onData: (qr: SessionQr | null) => void,
  onError: (error: Error) => void,
): () => void {
  return onSnapshot(
    qrDocRef(sessionId),
    (snapshot) => {
      const data = snapshot.data();
      const token = typeof data?.token === 'string' ? data.token : '';
      if (!snapshot.exists() || !token) {
        onData(null);
        return;
      }
      const createdAt = data?.createdAt?.toDate?.() ?? null;
      onData({ token, createdAt });
    },
    (error) => onError(error),
  );
}
