import { initializeApp, getApps, getApp } from 'firebase/app';

import {
  initializeAuth,
  getAuth,
  getReactNativePersistence,
  connectAuthEmulator,
} from 'firebase/auth';

import {
  getFirestore,
  connectFirestoreEmulator,
} from 'firebase/firestore';

import AsyncStorage from '@react-native-async-storage/async-storage';

import { Platform } from 'react-native';

// ==========================================
// FIREBASE CONFIGURATION
// ==========================================

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

// ==========================================
// FIREBASE EMULATOR CONFIGURATION
// ==========================================

const USE_FIREBASE_EMULATOR =
  process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR === 'true';

// Browser berjalan di PC yang sama dengan Emulator.
// Android/iOS menggunakan IP lokal PC.
const FIREBASE_EMULATOR_HOST =
  Platform.OS === 'web' ? '127.0.0.1' : '192.168.0.188';

// ==========================================
// INITIALIZE FIREBASE APP
// ==========================================

const app = getApps().length > 0
  ? getApp()
  : initializeApp(firebaseConfig);

// ==========================================
// INITIALIZE FIREBASE AUTH
// ==========================================

function createFirebaseAuth() {
  if (Platform.OS === 'web') {
    return getAuth(app);
  }

  try {
    return initializeAuth(app, {
      persistence: getReactNativePersistence(AsyncStorage),
    });
  } catch (error) {
    const errorCode = (error as { code?: string }).code;

    if (errorCode === 'auth/already-initialized') {
      return getAuth(app);
    }

    throw error;
  }
}

export const auth = createFirebaseAuth();

// Hubungkan Authentication ke Emulator.
if (USE_FIREBASE_EMULATOR) {
  connectAuthEmulator(
    auth,
    `http://${FIREBASE_EMULATOR_HOST}:9099`,
    { disableWarnings: true },
  );

  console.log(
    `[Firebase] Authentication Emulator: ${FIREBASE_EMULATOR_HOST}:9099`,
  );
}

// ==========================================
// FIRESTORE DATABASE
// ==========================================

export const db = getFirestore(app);

// Hubungkan Firestore ke Emulator.
if (USE_FIREBASE_EMULATOR) {
  connectFirestoreEmulator(
    db,
    FIREBASE_EMULATOR_HOST,
    8080,
  );

  console.log(
    `[Firebase] Firestore Emulator: ${FIREBASE_EMULATOR_HOST}:8080`,
  );
}
