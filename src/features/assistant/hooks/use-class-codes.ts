import { useEffect, useState } from 'react';

import {
  subscribeClasses,
  subscribeClassesByLabIds,
} from '@/features/assistant/services/class-service';

/** Kode kelas per ID kelas, dengan opsi pembatasan berdasarkan laboratorium. */
export function useClassCodes(
  enabled = true,
  labIds?: string[],
): Map<string, string> {
  const [codes, setCodes] = useState<Map<string, string>>(() => new Map());

  useEffect(() => {
    if (!enabled) {
      setCodes(new Map());
      return;
    }

    const handleData = (classes: { id: string; kode: string }[]) => {
      setCodes(
        new Map(classes.map((item) => [item.id, item.kode])),
      );
    };

    const handleError = (error: Error) => {
      console.error('Gagal mengambil kode kelas:', error);
    };

    // Jika labIds diberikan, ambil kelas dari laboratorium tersebut saja.
    if (labIds !== undefined) {
      if (labIds.length === 0) {
        setCodes(new Map());
        return;
      }

      return subscribeClassesByLabIds(
        labIds,
        handleData,
        handleError,
      );
    }

    // Kompatibilitas sementara untuk pemanggil lama.
    return subscribeClasses(handleData, handleError);
  }, [enabled, labIds]);

  return codes;
}
