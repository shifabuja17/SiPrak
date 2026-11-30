import { useEffect, useMemo, useState } from 'react';

import { subscribeMataKuliah, subscribeRooms } from '../services/catalog-service';
import { subscribeAllClasses } from '../services/class-service';
import type { MataKuliah, PracticumClass, Room } from '../types';

export interface AcademicCatalog {
  mataKuliah: MataKuliah[];
  rooms: Room[];
  classes: PracticumClass[];
  mataKuliahById: Map<string, MataKuliah>;
  roomById: Map<string, Room>;
  classById: Map<string, PracticumClass>;
  loading: boolean;
  error: string;
}

/**
 * Data katalog Aslab (mata kuliah, ruangan, semua kelas) secara real-time.
 * `enabled` false = tidak berlangganan (mis. sebelum peran pengguna dipastikan).
 */
export function useAcademicCatalog(enabled = true, retryKey = 0): AcademicCatalog {
  const [mataKuliah, setMataKuliah] = useState<MataKuliah[] | null>(null);
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [classes, setClasses] = useState<PracticumClass[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!enabled) return;
    setError('');
    const onError = (err: Error) => setError(err.message);
    const unsubscribers = [
      subscribeMataKuliah(setMataKuliah, onError),
      subscribeRooms(setRooms, onError),
      subscribeAllClasses(setClasses, onError),
    ];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [enabled, retryKey]);

  return useMemo(() => {
    const mk = mataKuliah ?? [];
    const rm = rooms ?? [];
    const cl = classes ?? [];
    return {
      mataKuliah: mk,
      rooms: rm,
      classes: cl,
      mataKuliahById: new Map(mk.map((item) => [item.kode, item])),
      roomById: new Map(rm.map((item) => [item.id, item])),
      classById: new Map(cl.map((item) => [item.id, item])),
      loading: enabled && !error && (mataKuliah === null || rooms === null || classes === null),
      error,
    };
  }, [mataKuliah, rooms, classes, enabled, error]);
}
