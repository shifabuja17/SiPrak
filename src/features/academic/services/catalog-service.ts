import {
  collection,
  deleteDoc,
  getDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/lib/firebase';

import { mapMataKuliah, mapRoom } from '../mappers';
import { COLLECTIONS, type MataKuliah, type Room } from '../types';

// ==========================================
// MATA KULIAH
// ==========================================

export function subscribeMataKuliah(
  onData: (list: MataKuliah[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    // Diurutkan di aplikasi supaya tidak butuh index komposit (semester + nama).
    collection(db, COLLECTIONS.mataKuliah),
    (snapshot) =>
      onData(
        snapshot.docs
          .map((item) => mapMataKuliah(item.id, item.data()))
          .sort((a, b) => a.semester - b.semester || a.nama.localeCompare(b.nama, 'id')),
      ),
    onError,
  );
}

export interface LatePolicyInput {
  gracePeriodMenit: number;
  nominalDenda: number;
}

/** Aslab mengatur toleransi & denda satu mata kuliah; berlaku untuk sesi yang dibuka setelahnya. */
export async function updateMataKuliahPolicy(kode: string, input: LatePolicyInput): Promise<void> {
  if (!Number.isInteger(input.gracePeriodMenit) || input.gracePeriodMenit < 0 || input.gracePeriodMenit > 180) {
    throw new Error('Toleransi keterlambatan harus bilangan bulat 0–180 menit.');
  }
  if (!Number.isInteger(input.nominalDenda) || input.nominalDenda <= 0) {
    throw new Error('Nominal denda harus bilangan bulat lebih dari 0.');
  }
  await updateDoc(doc(db, COLLECTIONS.mataKuliah, kode), {
    gracePeriodMenit: input.gracePeriodMenit,
    nominalDenda: input.nominalDenda,
    updatedAt: serverTimestamp(),
  });
}

// ==========================================
// RUANGAN (koleksi `laboratories`)
// ==========================================

export function subscribeRooms(onData: (list: Room[]) => void, onError: (error: Error) => void): Unsubscribe {
  return onSnapshot(
    collection(db, COLLECTIONS.rooms),
    (snapshot) =>
      onData(
        snapshot.docs
          .map((item) => mapRoom(item.id, item.data()))
          .sort((a, b) => a.nama.localeCompare(b.nama, 'id')),
      ),
    onError,
  );
}

export interface RoomInput {
  nama: string;
  lokasi: string;
  lat: number;
  lng: number;
  radius: number;
}

function validateRoom(input: RoomInput): RoomInput {
  const nama = input.nama.trim();
  if (!nama || nama.length > 100) throw new Error('Nama ruangan wajib diisi (maks. 100 karakter).');
  if (!Number.isFinite(input.lat) || input.lat < -90 || input.lat > 90) throw new Error('Latitude harus di antara -90 dan 90.');
  if (!Number.isFinite(input.lng) || input.lng < -180 || input.lng > 180) throw new Error('Longitude harus di antara -180 dan 180.');
  if (!Number.isFinite(input.radius) || input.radius < 5 || input.radius > 1000) throw new Error('Radius presensi harus 5–1000 meter.');
  return { nama, lokasi: input.lokasi.trim(), lat: input.lat, lng: input.lng, radius: Math.round(input.radius) };
}

function roomSlug(nama: string): string {
  return nama.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export async function createRoom(input: RoomInput): Promise<string> {
  const valid = validateRoom(input);
  const id = roomSlug(valid.nama) || `ruang-${Date.now()}`;
  const existing = await getDocs(query(collection(db, COLLECTIONS.rooms), where('nama', '==', valid.nama), limit(1)));
  if (!existing.empty) throw new Error('Ruangan dengan nama ini sudah ada.');
  await setDoc(doc(db, COLLECTIONS.rooms, id), { ...valid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  return id;
}

export async function updateRoom(id: string, input: RoomInput): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.rooms, id), { ...validateRoom(input), updatedAt: serverTimestamp() });
}

/** Ruangan hanya bisa dihapus bila tidak dipakai kelas mana pun. */
export async function deleteRoom(id: string): Promise<void> {
  const used = await getDocs(query(collection(db, COLLECTIONS.classes), where('labId', '==', id), limit(1)));
  if (!used.empty) throw new Error('Ruangan masih dipakai kelas. Pindahkan kelasnya ke ruangan lain dulu.');
  await deleteDoc(doc(db, COLLECTIONS.rooms, id));
}

/** Ruangan dalam bentuk titik peta (`latitude`/`longitude`) untuk cek radius & Maps. */
export interface RoomLocation extends Room {
  name: string;
  latitude: number;
  longitude: number;
}

export function toRoomLocation(room: Room): RoomLocation {
  return { ...room, name: room.nama, latitude: room.lat, longitude: room.lng };
}

function hasCoordinates(room: Room): boolean {
  return !(room.lat === 0 && room.lng === 0);
}

/** Satu ruangan real-time; `null` bila tidak ada atau koordinatnya belum diatur. */
export function subscribeRoomLocation(
  id: string,
  onData: (room: RoomLocation | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, COLLECTIONS.rooms, id),
    (snapshot) => {
      const room = snapshot.exists() ? mapRoom(snapshot.id, snapshot.data()) : null;
      onData(room && hasCoordinates(room) ? toRoomLocation(room) : null);
    },
    onError,
  );
}

export async function getRoomLocation(id: string): Promise<RoomLocation | null> {
  const snapshot = await getDoc(doc(db, COLLECTIONS.rooms, id));
  const room = snapshot.exists() ? mapRoom(snapshot.id, snapshot.data()) : null;
  return room && hasCoordinates(room) ? toRoomLocation(room) : null;
}
