/**
 * FR-23 — Menentukan penerima notifikasi berdasarkan peristiwa.
 *
 * - Pembukaan sesi & perubahan jadwal -> praktikan aktif kelas terkait (`classMembers`).
 * - Keputusan izin -> hanya praktikan pemilik pengajuan.
 */
import { getActiveClassMembers } from '@/features/academic/services/class-member-service';

/** UID praktikan aktif sebuah kelas. */
export async function getClassMemberUids(classId: string): Promise<string[]> {
  const members = await getActiveClassMembers(classId, 'praktikan');
  return members.map((member) => member.userId);
}

/** UID Asprak aktif sebuah kelas. */
export async function getClassAsprakUids(classId: string): Promise<string[]> {
  const members = await getActiveClassMembers(classId, 'asprak');
  return members.map((member) => member.userId);
}

/** Gabungan praktikan beberapa kelas tanpa duplikat. */
export async function getMemberUidsOfClasses(classIds: string[]): Promise<string[]> {
  const uniqueClassIds = [...new Set(classIds.filter(Boolean))];
  const groups = await Promise.all(uniqueClassIds.map(getClassMemberUids));
  return [...new Set(groups.flat())];
}
