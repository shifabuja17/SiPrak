import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/lib/firebase';

// ==========================================
// TIPE LABORATORIUM KHUSUS ASISTEN
// Mendukung ID dinamis dari P1.
// ==========================================

export interface AsprakLaboratory {
  id: string;
  name: string;
  radius: number;
  gracePeriodMenit: number | null;
  nominalDenda: number | null;
}

// ==========================================
// MEMBACA KEANGGOTAAN AKTIF ASPRAK
// ==========================================

export function subscribeAsprakLabIds(
  userId: string,
  onData: (labIds: string[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const validUserId = userId.trim();

  if (!validUserId) {
    onError(new Error('ID pengguna tidak ditemukan.'));
    return () => {};
  }

  const membershipsQuery = query(
    collection(db, 'labMembers'),
    where('userId', '==', validUserId),
    where('aktif', '==', true),
    where('peran', '==', 'asprak'),
  );

  return onSnapshot(
    membershipsQuery,
    (snapshot) => {
      const labIds = Array.from(
        new Set(
          snapshot.docs
            .map((item) => {
              const data = item.data();

              if (
                data.userId !== validUserId ||
                data.aktif !== true ||
                data.peran !== 'asprak' ||
                typeof data.labId !== 'string'
              ) {
                return null;
              }

              const labId = data.labId.trim();
              return labId.length > 0 ? labId : null;
            })
            .filter((labId): labId is string => labId !== null),
        ),
      ).sort();

      onData(labIds);
    },
    onError,
  );
}

// ==========================================
// MAPPING DOKUMEN LABORATORIUM
// ==========================================

function mapAsprakLaboratory(
  id: string,
  data: DocumentData,
): AsprakLaboratory {
  const nameValue = data.nama ?? data.name;

  if (
    typeof nameValue !== 'string' ||
    nameValue.trim().length === 0
  ) {
    throw new Error(
      `Nama laboratorium "${id}" tidak valid.`,
    );
  }

  const radius =
    typeof data.radius === 'number' &&
    Number.isFinite(data.radius) &&
    data.radius > 0
      ? data.radius
      : 50;

  const gracePeriodMenit =
    typeof data.gracePeriodMenit === 'number' &&
    Number.isInteger(data.gracePeriodMenit) &&
    data.gracePeriodMenit >= 0
      ? data.gracePeriodMenit
      : null;

  const nominalDenda =
    typeof data.nominalDenda === 'number' &&
    Number.isSafeInteger(data.nominalDenda) &&
    data.nominalDenda >= 0
      ? data.nominalDenda
      : null;

  return {
    id,
    name: nameValue.trim(),
    radius,
    gracePeriodMenit,
    nominalDenda,
  };
}

// ==========================================
// MENDENGARKAN DETAIL LAB ASPRAK REAL-TIME
// ==========================================

export function subscribeAsprakLaboratories(
  labIds: string[],
  onData: (laboratories: AsprakLaboratory[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const validLabIds = Array.from(
    new Set(
      labIds
        .filter((id) => typeof id === 'string')
        .map((id) => id.trim())
        .filter((id) => id.length > 0),
    ),
  );

  if (validLabIds.length === 0) {
    onData([]);
    return () => {};
  }

  let active = true;

  const laboratoriesById = new Map<string, AsprakLaboratory>();
  const readyLabIds = new Set<string>();

  function emitLaboratories() {
    if (!active || readyLabIds.size !== validLabIds.length) {
      return;
    }

    const laboratories = validLabIds
      .map((id) => laboratoriesById.get(id))
      .filter(
        (item): item is AsprakLaboratory => item !== undefined,
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));

    onData(laboratories);
  }

  const unsubscribers = validLabIds.map((labId) =>
    onSnapshot(
      doc(db, 'laboratories', labId),
      (snapshot) => {
        if (!active) return;

        if (!snapshot.exists()) {
          laboratoriesById.delete(labId);
          readyLabIds.add(labId);
          emitLaboratories();
          return;
        }

        try {
          laboratoriesById.set(
            labId,
            mapAsprakLaboratory(
              snapshot.id,
              snapshot.data(),
            ),
          );

          readyLabIds.add(labId);
          emitLaboratories();
        } catch (error) {
          onError(
            error instanceof Error
              ? error
              : new Error('Gagal membaca data laboratorium.'),
          );
        }
      },
      (error) => {
        if (active) onError(error);
      },
    ),
  );

  return () => {
    active = false;

    unsubscribers.forEach((unsubscribe) => unsubscribe());

    laboratoriesById.clear();
    readyLabIds.clear();
  };
}
