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
 *
 * QR hanya berlaku {@link QR_TTL_MINUTES} menit sejak dibuat (`createdAt` = waktu server,
 * diperiksa di rules). Setelah itu Asprak menekan "Perbarui QR" untuk membuat token baru.
 */

/** Masa berlaku QR presensi; harus sama dengan `duration.value(10, 'm')` di firestore.rules. */
export const QR_TTL_MINUTES = 10;
export const QR_TTL_MS = QR_TTL_MINUTES * 60 * 1000;

const QR_PREFIX = 'SIPRAK-PRESENSI';
const QR_VERSION = 'v2';
/** QR lama (tanpa waktu kedaluwarsa) tetap bisa dibaca; rules tetap menolak bila sudah lewat. */
const LEGACY_QR_VERSION = 'v1';

export interface SessionQr {
  token: string;
  /** Waktu server saat token dibuat (perkiraan lokal selama penulisan belum tersimpan). */
  createdAt: Date | null;
  /** `createdAt` + masa berlaku. */
  expiresAt: Date | null;
}

export function qrDocRef(sessionId: string) {
  return doc(db, 'sessions', sessionId, 'private', 'qr');
}

/** Token acak 32 karakter heksadesimal. */
export function generateQrToken(): string {
  return Crypto.randomUUID().replace(/-/g, '');
}

/** Isi QR: `SIPRAK-PRESENSI:v2:{sessionId}:{token}:{expiresAtMs}`. */
export function buildQrPayload(sessionId: string, token: string, expiresAt: Date | null): string {
  return `${QR_PREFIX}:${QR_VERSION}:${sessionId}:${token}:${expiresAt ? expiresAt.getTime() : 0}`;
}

/**
 * Membaca isi QR; null bila bukan QR presensi SiPrak. `expiresAt` null bila QR tidak
 * menyertakan waktu kedaluwarsa (format lama).
 */
export function parseQrPayload(raw: string): { sessionId: string; token: string; expiresAt: Date | null } | null {
  const parts = raw.trim().split(':');
  if (parts[0] !== QR_PREFIX) return null;
  const legacy = parts.length === 4 && parts[1] === LEGACY_QR_VERSION;
  if (!legacy && !(parts.length === 5 && parts[1] === QR_VERSION)) return null;
  const [, , sessionId, token, expiresRaw] = parts;
  if (!sessionId || !/^[0-9a-f]{32}$/i.test(token)) return null;
  const expiresMs = legacy ? 0 : Number(expiresRaw);
  return { sessionId, token, expiresAt: Number.isFinite(expiresMs) && expiresMs > 0 ? new Date(expiresMs) : null };
}

/** QR sudah lewat masa berlakunya (dihitung dari jam perangkat). */
export function isQrExpired(expiresAt: Date | null, now = Date.now()): boolean {
  return expiresAt !== null && now >= expiresAt.getTime();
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
      // Perkiraan waktu server dipakai selama token baru belum tersimpan, supaya hitung
      // mundur langsung tampil.
      const data = snapshot.data({ serverTimestamps: 'estimate' });
      const token = typeof data?.token === 'string' ? data.token : '';
      if (!snapshot.exists() || !token) {
        onData(null);
        return;
      }
      const createdAt: Date | null = data?.createdAt?.toDate?.() ?? null;
      onData({ token, createdAt, expiresAt: createdAt ? new Date(createdAt.getTime() + QR_TTL_MS) : null });
    },
    (error) => onError(error),
  );
}
