import { doc, getDoc } from 'firebase/firestore';
import { useEffect, useState } from 'react';

import { db } from '@/lib/firebase';

/** Cache nama pengguna selama aplikasi berjalan (nama jarang berubah). */
const cache = new Map<string, string>();

/** Nama praktikan untuk daftar tagihan; UID yang gagal dibaca tampil sebagai "Praktikan". */
export function useUserNames(userIds: readonly string[]): Record<string, string> {
  const key = [...new Set(userIds.filter(Boolean))].sort().join('|');
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    const ids = key ? key.split('|') : [];
    const missing = ids.filter((id) => !cache.has(id));

    const publish = () => {
      if (active) setNames(Object.fromEntries(ids.map((id) => [id, cache.get(id) ?? 'Praktikan'])));
    };
    publish();
    if (!missing.length) return undefined;

    Promise.all(
      missing.map(async (id) => {
        try {
          const snapshot = await getDoc(doc(db, 'users', id));
          const nama = snapshot.get('nama');
          cache.set(id, typeof nama === 'string' && nama.trim() ? nama.trim() : 'Praktikan');
        } catch {
          cache.set(id, 'Praktikan');
        }
      }),
    ).then(publish);

    return () => {
      active = false;
    };
  }, [key]);

  return names;
}
