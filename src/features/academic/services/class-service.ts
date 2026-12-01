import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/lib/firebase';

import { classDocId, mapClass, mapClassMember, mapJadwal } from '../mappers';
import { COLLECTIONS, type Jadwal, type PracticumClass } from '../types';
import { assertNoPraktikanFixedScheduleConflict } from './praktikan-fixed-schedule';

/** Batas nilai `in` per query Firestore. */
const IN_LIMIT = 30;

export function chunk<T>(items: T[], size = IN_LIMIT): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

/** Semua kelas (Aslab). */
export function subscribeAllClasses(onData: (list: PracticumClass[]) => void, onError: (error: Error) => void): Unsubscribe {
  return onSnapshot(
    collection(db, COLLECTIONS.classes),
    (snapshot) => onData(snapshot.docs.map((item) => mapClass(item.id, item.data())).sort((a, b) => a.kode.localeCompare(b.kode, 'id'))),
    onError,
  );
}

/** Kelas berdasarkan daftar ID (Asprak/Praktikan, dari keanggotaan). */
export function subscribeClassesByIds(
  ids: string[],
  onData: (list: PracticumClass[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) {
    onData([]);
    return () => {};
  }
  const parts = new Map<number, PracticumClass[]>();
  const groups = chunk(unique);
  const unsubscribers = groups.map((group, index) =>
    onSnapshot(
      query(collection(db, COLLECTIONS.classes), where(documentId(), 'in', group)),
      (snapshot) => {
        parts.set(index, snapshot.docs.map((item) => mapClass(item.id, item.data())));
        if (parts.size === groups.length) {
          onData([...parts.values()].flat().sort((a, b) => a.kode.localeCompare(b.kode, 'id')));
        }
      },
      onError,
    ),
  );
  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

export async function getClass(id: string): Promise<PracticumClass | null> {
  const snapshot = await getDoc(doc(db, COLLECTIONS.classes, id));
  return snapshot.exists() ? mapClass(snapshot.id, snapshot.data()) : null;
}

export interface ClassInput {
  periode: string;
  mataKuliahId: string;
  /** Mis. "E2". */
  kelas: string;
  /** Singkatan mata kuliah untuk kode kelas, mis. "SO". */
  singkatan: string;
  labId: string;
  jadwal: Jadwal | null;
}

const KELAS_PATTERN = /^[A-Z]\d{1,2}$/;

export function validateClassInput(input: ClassInput): ClassInput & { kode: string } {
  const periode = input.periode.trim();
  const kelas = input.kelas.trim().toUpperCase();
  if (!periode) throw new Error('Periode wajib diisi, mis. "2026/2027-Ganjil".');
  if (!input.mataKuliahId.trim()) throw new Error('Pilih mata kuliah.');
  if (!KELAS_PATTERN.test(kelas)) throw new Error('Kelas harus berupa huruf + angka, mis. E2 atau D1.');
  if (!input.labId.trim()) throw new Error('Pilih ruangan.');
  if (input.jadwal !== null && !mapJadwal(input.jadwal)) {
    throw new Error('Jadwal tidak valid: pilih hari dan jam HH:MM.');
  }
  if (input.jadwal && input.jadwal.jamSelesai <= input.jadwal.jamMulai) {
    throw new Error('Jam selesai harus setelah jam mulai.');
  }
  const kode = `${input.singkatan.trim().toUpperCase()}-${kelas}`;
  return { ...input, periode, kelas, kode, labId: input.labId.trim(), mataKuliahId: input.mataKuliahId.trim() };
}

/** Membuat kelas; ID = `{periode}_{kode}` sehingga kode kelas unik per periode. */
export async function createClass(input: ClassInput): Promise<string> {
  const valid = validateClassInput(input);
  const id = classDocId(valid.periode, valid.kode);
  const ref = doc(db, COLLECTIONS.classes, id);
  if ((await getDoc(ref)).exists()) throw new Error(`Kelas ${valid.kode} sudah ada pada periode ${valid.periode}.`);
  await setDoc(ref, {
    periode: valid.periode,
    mataKuliahId: valid.mataKuliahId,
    kelas: valid.kelas,
    kode: valid.kode,
    labId: valid.labId,
    jadwal: valid.jadwal,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return id;
}

/** Mengubah ruangan / jadwal kelas (mata kuliah, kelas, dan periode tetap karena menjadi ID). */
export async function updateClassSchedule(id: string, labId: string, jadwal: Jadwal | null): Promise<void> {
  if (!labId.trim()) throw new Error('Pilih ruangan.');
  if (jadwal !== null && !mapJadwal(jadwal)) throw new Error('Jadwal tidak valid.');
  if (jadwal && jadwal.jamSelesai <= jadwal.jamMulai) throw new Error('Jam selesai harus setelah jam mulai.');

  // Ambil anggota berdasarkan classId saja agar tidak membutuhkan composite index baru.
  const membersSnapshot = await getDocs(query(
    collection(db, COLLECTIONS.classMembers),
    where('classId', '==', id),
  ));
  const praktikanIds = membersSnapshot.docs
    .map((item) => mapClassMember(item.id, item.data()))
    .filter((member) => member.aktif && member.peran === 'praktikan')
    .map((member) => member.userId);
  await assertNoPraktikanFixedScheduleConflict({ classId: id, userIds: praktikanIds, jadwalOverride: jadwal });

  await updateDoc(doc(db, COLLECTIONS.classes, id), { labId: labId.trim(), jadwal, updatedAt: serverTimestamp() });
}

/** Kelas hanya bisa dihapus bila belum punya sesi dan anggota. */
export async function deleteClass(id: string): Promise<void> {
  const [sessions, members] = await Promise.all([
    getDocs(query(collection(db, COLLECTIONS.sessions), where('classId', '==', id), limit(1))),
    getDocs(query(collection(db, COLLECTIONS.classMembers), where('classId', '==', id), limit(1))),
  ]);
  if (!sessions.empty) throw new Error('Kelas sudah punya sesi, tidak dapat dihapus.');
  if (!members.empty) throw new Error('Kelas masih punya anggota. Keluarkan atau pindahkan anggotanya dulu.');
  await deleteDoc(doc(db, COLLECTIONS.classes, id));
}

/** Membuat banyak kelas sekaligus (bulk insert); semua atau tidak sama sekali. */
export async function createClassesBulk(inputs: ClassInput[]): Promise<string[]> {
  if (inputs.length === 0) return [];
  if (inputs.length > 500) throw new Error('Maksimal 500 kelas per unggahan.');
  const valid = inputs.map(validateClassInput);
  const ids = valid.map((item) => classDocId(item.periode, item.kode));
  if (new Set(ids).size !== ids.length) throw new Error('Ada kode kelas ganda dalam unggahan.');
  const existing = await Promise.all(ids.map((id) => getDoc(doc(db, COLLECTIONS.classes, id))));
  const taken = existing.filter((snap) => snap.exists()).map((snap) => snap.id);
  if (taken.length > 0) throw new Error(`Kelas sudah ada: ${taken.join(', ')}`);

  const batch = writeBatch(db);
  valid.forEach((item, index) => {
    batch.set(doc(db, COLLECTIONS.classes, ids[index]), {
      periode: item.periode,
      mataKuliahId: item.mataKuliahId,
      kelas: item.kelas,
      kode: item.kode,
      labId: item.labId,
      jadwal: item.jadwal,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  await batch.commit();
  return ids;
}
