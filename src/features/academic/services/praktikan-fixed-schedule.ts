import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  query,
  where,
} from 'firebase/firestore';

import { db } from '@/lib/firebase';

import { mapClass, mapClassMember } from '../mappers';
import type { Jadwal } from '../types';

const IN_LIMIT = 30;

function chunks<T>(items: T[], size = IN_LIMIT): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
}

function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function jadwalText(jadwal: Jadwal): string {
  const days = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
  return `${days[jadwal.hari]} ${jadwal.jamMulai}–${jadwal.jamSelesai}`;
}

/**
 * Memastikan Praktikan tidak ditambahkan ke dua kelas dengan jadwal reguler mingguan
 * yang beririsan. Dipakai oleh alur Aslab, yang memang memiliki akses lintas kelas.
 */
export async function assertNoPraktikanFixedScheduleConflict(input: {
  classId: string;
  userIds: readonly string[];
  jadwalOverride?: Jadwal | null;
  ignoredClassIds?: readonly string[];
}): Promise<void> {
  const userIds = [...new Set(input.userIds.filter(Boolean))];
  if (userIds.length === 0) return;

  const targetSnapshot = await getDoc(doc(db, 'classes', input.classId));
  if (!targetSnapshot.exists()) throw new Error('Kelas tujuan tidak ditemukan.');
  const targetClass = mapClass(targetSnapshot.id, targetSnapshot.data());
  const targetJadwal = input.jadwalOverride === undefined ? targetClass.jadwal : input.jadwalOverride;
  if (!targetJadwal) return;

  const ignored = new Set([input.classId, ...(input.ignoredClassIds ?? [])]);
  const membershipSnapshots = await Promise.all(chunks(userIds).map((group) =>
    getDocs(query(collection(db, 'classMembers'), where('userId', 'in', group))),
  ));

  const sharedUsersByClass = new Map<string, Set<string>>();
  for (const snapshot of membershipSnapshots) {
    for (const item of snapshot.docs) {
      const member = mapClassMember(item.id, item.data());
      if (!member.aktif || member.peran !== 'praktikan' || ignored.has(member.classId)) continue;
      if (!userIds.includes(member.userId)) continue;
      const shared = sharedUsersByClass.get(member.classId) ?? new Set<string>();
      shared.add(member.userId);
      sharedUsersByClass.set(member.classId, shared);
    }
  }

  const otherClassIds = [...sharedUsersByClass.keys()];
  if (otherClassIds.length === 0) return;
  const classSnapshots = await Promise.all(chunks(otherClassIds).map((group) =>
    getDocs(query(collection(db, 'classes'), where(documentId(), 'in', group))),
  ));

  for (const snapshot of classSnapshots) {
    for (const item of snapshot.docs) {
      const otherClass = mapClass(item.id, item.data());
      // Keanggotaan periode lama yang masih aktif tidak boleh memblokir jadwal semester ini.
      if (targetClass.periode && otherClass.periode !== targetClass.periode) continue;
      const otherJadwal = otherClass.jadwal;
      if (!otherJadwal || otherJadwal.hari !== targetJadwal.hari) continue;
      if (!overlaps(targetJadwal.jamMulai, targetJadwal.jamSelesai, otherJadwal.jamMulai, otherJadwal.jamSelesai)) continue;

      const count = sharedUsersByClass.get(otherClass.id)?.size ?? 0;
      throw new Error(
        `Jadwal reguler ${targetClass.kode} (${jadwalText(targetJadwal)}) bentrok dengan ${otherClass.kode} (${jadwalText(otherJadwal)}). Ada ${count} Praktikan yang terdaftar di kedua kelas. Ubah jadwal kelas atau pilih anggota lain terlebih dahulu.`,
      );
    }
  }
}
