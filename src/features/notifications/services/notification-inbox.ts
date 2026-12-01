import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/lib/firebase';

import type { NotificationPayload } from '../types';

/**
 * Riwayat notifikasi per pengguna: `notifications/{autoId}` berisi `userId`, `type`,
 * `title` (head), `body`, `data`, `read`, `createdAt`.
 *
 * Ditulis bersamaan dengan pengiriman push, jadi riwayat tetap ada walau push gagal
 * terkirim (mis. Expo Go Android tidak mendukung push jarak jauh).
 */

export const NOTIFICATIONS_COLLECTION = 'notifications';

/** Batas operasi satu batch Firestore. */
const BATCH_LIMIT = 450;

export interface InboxNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, string>;
  read: boolean;
  createdAt: Date | null;
}

function toDate(value: unknown): Date | null {
  if (value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  return value instanceof Date ? value : null;
}

function readData(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {};
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === 'string') result[key] = item;
  }
  return result;
}

/** Menyimpan satu notifikasi ke riwayat setiap penerima. */
export async function saveToInbox(uids: readonly string[], payload: NotificationPayload): Promise<void> {
  const unique = [...new Set(uids.filter(Boolean))];
  for (let start = 0; start < unique.length; start += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const uid of unique.slice(start, start + BATCH_LIMIT)) {
      batch.set(doc(collection(db, NOTIFICATIONS_COLLECTION)), {
        userId: uid,
        type: payload.type,
        title: payload.title,
        body: payload.body,
        data: payload.data,
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }
}

/** Riwayat notifikasi milik `uid` secara real-time (terbaru di depan). */
export function subscribeMyNotifications(
  uid: string,
  onData: (items: InboxNotification[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, NOTIFICATIONS_COLLECTION), where('userId', '==', uid)),
    (snapshot) => {
      const items = snapshot.docs.map((item) => {
        const data = item.data();
        return {
          id: item.id,
          type: typeof data.type === 'string' ? data.type : '',
          title: typeof data.title === 'string' ? data.title : 'Notifikasi',
          body: typeof data.body === 'string' ? data.body : '',
          data: readData(data.data),
          read: data.read === true,
          createdAt: toDate(data.createdAt),
        };
      });
      items.sort((a, b) => (b.createdAt?.getTime() ?? Date.now()) - (a.createdAt?.getTime() ?? Date.now()));
      onData(items);
    },
    onError,
  );
}

/** Menandai notifikasi sudah dibaca. */
export async function markNotificationsRead(ids: readonly string[]): Promise<void> {
  for (let start = 0; start < ids.length; start += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const id of ids.slice(start, start + BATCH_LIMIT)) {
      batch.update(doc(db, NOTIFICATIONS_COLLECTION, id), { read: true });
    }
    await batch.commit();
  }
}
