import { FieldValue, type Firestore } from 'firebase-admin/firestore';

import { expoAccessToken } from './env';
import { COLLECTIONS } from './firebase';

/**
 * Push notification lewat Expo Push Service, memakai token yang sama dengan sistem
 * notifikasi Sprint 3 (`pushTokens/{uid}.tokens`). Expo meneruskan ke FCM/APNs.
 * Setiap pesan juga disimpan ke riwayat notifikasi aplikasi (`notifications`), sehingga
 * tetap terbaca walau push gagal. Kegagalan tidak pernah menggagalkan pembayaran.
 */

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
/** Sama dengan channel Android di aplikasi (features/notifications/types.ts). */
const CHANNEL_ID = 'siprak-default';

export type PaymentNotificationType =
  | 'fine_created'
  | 'payment_success'
  | 'payment_pending'
  | 'payment_failed'
  | 'payment_expired';

export interface PushMessage {
  type: PaymentNotificationType;
  title: string;
  body: string;
  data?: Record<string, string>;
}

interface ExpoTicket {
  status: 'ok' | 'error';
  details?: { error?: string };
}

/** Riwayat notifikasi: bentuk dokumen sama dengan yang ditulis aplikasi. */
async function saveToInbox(db: Firestore, uid: string, message: PushMessage): Promise<void> {
  try {
    await db.collection(COLLECTIONS.notifications).add({
      userId: uid,
      type: message.type,
      title: message.title,
      body: message.body,
      data: message.data ?? {},
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    console.error('[siprak-payment] save notification history failed', error);
  }
}

export async function notifyUser(db: Firestore, uid: string, message: PushMessage): Promise<void> {
  await saveToInbox(db, uid, message);
  try {
    const snapshot = await db.collection(COLLECTIONS.pushTokens).doc(uid).get();
    const tokens = (snapshot.get('tokens') as unknown[] | undefined)?.filter(
      (token): token is string => typeof token === 'string' && token.length > 0,
    );
    if (!tokens?.length) return;

    const accessToken = expoAccessToken();
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(
        tokens.map((to) => ({
          to,
          title: message.title,
          body: message.body,
          data: { ...message.data, type: message.type },
          sound: 'default',
          channelId: CHANNEL_ID,
        })),
      ),
    });

    const result = (await response.json().catch(() => null)) as { data?: ExpoTicket[] } | null;
    const invalid = (result?.data ?? [])
      .map((ticket, index) => (ticket.details?.error === 'DeviceNotRegistered' ? tokens[index] : null))
      .filter((token): token is string => token !== null);
    if (invalid.length) {
      await db
        .collection(COLLECTIONS.pushTokens)
        .doc(uid)
        .update({ tokens: FieldValue.arrayRemove(...invalid) });
    }
  } catch (error) {
    console.error('[siprak-payment] push notification failed', error);
  }
}
