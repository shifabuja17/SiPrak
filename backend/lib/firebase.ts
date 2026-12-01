import { cert, getApps, initializeApp, type App, type ServiceAccount } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

import { firebaseServiceAccount } from './env';

/** Satu instance Firebase Admin per proses (fungsi Vercel dipakai ulang antar-request). */
function adminApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;
  return initializeApp({ credential: cert(firebaseServiceAccount() as ServiceAccount) });
}

export function db() {
  return getFirestore(adminApp());
}

export function adminAuth() {
  return getAuth(adminApp());
}

/** Nama koleksi yang disepakati di SRS Sprint 4. */
export const COLLECTIONS = {
  fines: 'fines',
  payments: 'payments',
  sessions: 'sessions',
  users: 'users',
  pushTokens: 'pushTokens',
  notifications: 'notifications',
} as const;
