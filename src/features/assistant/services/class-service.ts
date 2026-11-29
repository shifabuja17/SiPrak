import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/lib/firebase';

export interface PracticumClass {
  id: string;
  nama: string;
  kode: string;
  deskripsi: string;
  labId: string | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  createdBy: string;
}

export interface ClassInput {
  nama: string;
  kode: string;
  deskripsi: string;
}

const classesRef = collection(db, 'classes');

// ==========================================
// MAPPING DATA KELAS
// ==========================================

function mapClassRecord(
  id: string,
  data: Record<string, any>,
): PracticumClass {
  return {
    id,
    nama: data.nama ?? '',
    kode: data.kode ?? '',
    deskripsi: data.deskripsi ?? '',
    labId: typeof data.labId === 'string' ? data.labId : null,
    createdAt: data.createdAt ?? null,
    updatedAt: data.updatedAt ?? null,
    createdBy: data.createdBy ?? '',
  };
}

// ==========================================
// VALIDASI INPUT
// ==========================================

function validateClassInput(input: ClassInput): ClassInput {
  const nama = input.nama.trim();
  const kode = input.kode.trim().toUpperCase();
  const deskripsi = input.deskripsi.trim();

  if (!nama) {
    throw new Error('Nama kelas wajib diisi.');
  }

  if (nama.length < 3 || nama.length > 100) {
    throw new Error('Nama kelas harus terdiri dari 3–100 karakter.');
  }

  if (!kode) {
    throw new Error('Kode kelas wajib diisi.');
  }

  if (!/^[A-Z0-9_-]{2,20}$/.test(kode)) {
    throw new Error(
      'Kode kelas hanya boleh berisi huruf, angka, garis bawah, atau tanda hubung (2–20 karakter).',
    );
  }

  if (deskripsi.length > 300) {
    throw new Error('Deskripsi maksimal 300 karakter.');
  }

  return { nama, kode, deskripsi };
}

function validateLabId(labId: string): string {
  const validLabId = labId.trim();

  if (!validLabId) {
    throw new Error('ID laboratorium wajib diisi.');
  }

  return validLabId;
}

// ==========================================
// VALIDASI KODE DUPLIKAT
// ==========================================

async function checkDuplicateCode(
  kode: string,
  excludedId?: string,
): Promise<void> {
  const duplicateQuery = query(
    classesRef,
    where('kode', '==', kode),
  );

  const snapshot = await getDocs(duplicateQuery);

  const isDuplicate = snapshot.docs.some(
    (item) => item.id !== excludedId,
  );

  if (isDuplicate) {
    throw new Error('Kode kelas sudah digunakan.');
  }
}

// ==========================================
// MEMBACA SEMUA KELAS
// KOMPATIBILITAS PEMANGGIL LAMA
// ==========================================

export function subscribeClasses(
  onData: (classes: PracticumClass[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const classQuery = query(
    classesRef,
    orderBy('nama', 'asc'),
  );

  return onSnapshot(
    classQuery,
    (snapshot) => {
      const classes = snapshot.docs.map((item) =>
        mapClassRecord(item.id, item.data()),
      );

      onData(classes);
    },
    onError,
  );
}

// ==========================================
// MEMBACA KELAS BERDASARKAN LABORATORIUM
// FR-14
// ==========================================

export function subscribeClassesByLabIds(
  labIds: string[],
  onData: (classes: PracticumClass[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const validLabIds = Array.from(
    new Set(
      labIds
        .filter((labId) => typeof labId === 'string')
        .map((labId) => labId.trim())
        .filter((labId) => labId.length > 0),
    ),
  );

  if (validLabIds.length === 0) {
    onData([]);
    return () => {};
  }

  let active = true;

  const classesById = new Map<string, PracticumClass>();
  const classIdsByLab = new Map<string, Set<string>>();
  const readyLabIds = new Set<string>();

  function emitClasses() {
    if (!active || readyLabIds.size !== validLabIds.length) {
      return;
    }

    const classes = Array.from(classesById.values()).sort(
      (a, b) => a.nama.localeCompare(b.nama, 'id'),
    );

    onData(classes);
  }

  const unsubscribers = validLabIds.map((labId) => {
    const labClassesQuery = query(
      classesRef,
      where('labId', '==', labId),
    );

    return onSnapshot(
      labClassesQuery,
      (snapshot) => {
        if (!active) return;

        const nextClassIds = new Set<string>();

        snapshot.docs.forEach((item) => {
          const data = item.data();

          if (data.labId !== labId) return;

          nextClassIds.add(item.id);
          classesById.set(
            item.id,
            mapClassRecord(item.id, data),
          );
        });

        // Membersihkan kelas yang sudah pindah atau dihapus.
        const previousIds = classIdsByLab.get(labId);

        previousIds?.forEach((classId) => {
          if (!nextClassIds.has(classId)) {
            classesById.delete(classId);
          }
        });

        classIdsByLab.set(labId, nextClassIds);
        readyLabIds.add(labId);

        emitClasses();
      },
      (error) => {
        if (active) onError(error);
      },
    );
  });

  return () => {
    active = false;

    unsubscribers.forEach((unsubscribe) => unsubscribe());

    classesById.clear();
    classIdsByLab.clear();
    readyLabIds.clear();
  };
}

// ==========================================
// MEMBACA SATU KELAS BERDASARKAN ID
// ==========================================

export function subscribeClassById(
  classId: string,
  onData: (item: PracticumClass | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const validClassId = classId.trim();

  if (!validClassId) {
    onError(new Error('ID kelas tidak valid.'));
    return () => {};
  }

  return onSnapshot(
    doc(db, 'classes', validClassId),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }

      onData(mapClassRecord(snapshot.id, snapshot.data()));
    },
    onError,
  );
}

// ==========================================
// CREATE
// ==========================================

export async function createClass(
  input: ClassInput,
  createdBy: string,
  labId: string,
): Promise<string> {
  if (!createdBy.trim()) {
    throw new Error('Identitas asisten tidak ditemukan.');
  }

  const validInput = validateClassInput(input);
  const validLabId = validateLabId(labId);

  await checkDuplicateCode(validInput.kode);

  const newClass = await addDoc(classesRef, {
    ...validInput,
    labId: validLabId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy,
  });

  return newClass.id;
}

// ==========================================
// UPDATE
// ==========================================

export async function updateClass(
  classId: string,
  input: ClassInput,
  labId: string,
): Promise<void> {
  if (!classId.trim()) {
    throw new Error('ID kelas tidak valid.');
  }

  const validInput = validateClassInput(input);
  const validLabId = validateLabId(labId);

  await checkDuplicateCode(validInput.kode, classId);

  await updateDoc(doc(db, 'classes', classId), {
    ...validInput,
    labId: validLabId,
    updatedAt: serverTimestamp(),
  });
}

// ==========================================
// DELETE
// ==========================================

export async function deleteClass(
  classId: string,
): Promise<void> {
  if (!classId.trim()) {
    throw new Error('ID kelas tidak valid.');
  }

  const membersRef = collection(
    db,
    'classes',
    classId,
    'members',
  );

  const schedulesQuery = query(
    collection(db, 'schedules'),
    where('classId', '==', classId),
  );

  const [membersSnapshot, schedulesSnapshot] =
    await Promise.all([
      getDocs(membersRef),
      getDocs(schedulesQuery),
    ]);

  if (!membersSnapshot.empty) {
    throw new Error(
      'Kelas tidak dapat dihapus karena masih memiliki peserta. Hapus atau pindahkan peserta terlebih dahulu.',
    );
  }

  if (!schedulesSnapshot.empty) {
    throw new Error(
      'Kelas tidak dapat dihapus karena masih memiliki jadwal praktikum.',
    );
  }

  await deleteDoc(doc(db, 'classes', classId));
}
