import { doc, getDoc, type Unsubscribe } from 'firebase/firestore';

import { db } from '@/lib/firebase';

import type { ClassMember, ClassMemberRole } from '../types';
import { subscribeActiveClassMembers } from './class-member-service';

export interface RosterEntry {
  uid: string;
  nama: string;
  nim: string | null;
  email: string | null;
  peran: ClassMemberRole;
}

/** Cache profil pengguna per sesi aplikasi supaya daftar peserta tidak membaca ulang `users`. */
const profileCache = new Map<string, Promise<Omit<RosterEntry, 'peran'>>>();

function readText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function getUserProfile(uid: string): Promise<Omit<RosterEntry, 'peran'>> {
  let cached = profileCache.get(uid);
  if (!cached) {
    cached = getDoc(doc(db, 'users', uid))
      .then((snap) => {
        const data = snap.data() ?? {};
        return {
          uid,
          nama: readText(data.nama) ?? readText(data.name) ?? 'Tanpa Nama',
          nim: readText(data.nim),
          email: readText(data.email),
        };
      })
      .catch(() => {
        profileCache.delete(uid);
        return { uid, nama: 'Tanpa Nama', nim: null, email: null };
      });
    profileCache.set(uid, cached);
  }
  return cached;
}

/**
 * Peserta aktif satu kelas lengkap dengan nama & NIM (gabungan `classMembers` + `users`).
 * Default hanya praktikan.
 */
export function subscribeClassRoster(
  classId: string,
  onData: (roster: RosterEntry[]) => void,
  onError: (error: Error) => void,
  peran: ClassMemberRole | undefined = 'praktikan',
): Unsubscribe {
  let version = 0;
  return subscribeActiveClassMembers(
    classId,
    (members: ClassMember[]) => {
      const current = ++version;
      Promise.all(members.map((member) => getUserProfile(member.userId).then((profile) => ({ ...profile, peran: member.peran }))))
        .then((roster) => {
          if (current === version) onData(roster.sort((a, b) => a.nama.localeCompare(b.nama, 'id')));
        })
        .catch((error: Error) => onError(error));
    },
    onError,
    peran,
  );
}
