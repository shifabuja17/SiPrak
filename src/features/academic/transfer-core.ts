import type { ClassMember, ClassMemberRole, PracticumClass } from './types';

/**
 * Tiap anggota yang dipindah = 2 operasi tulis (nonaktifkan asal + aktifkan tujuan),
 * jadi batas batch Firestore 500 operasi setara 250 anggota.
 */
const classMemberId = (classId: string, userId: string) => `${classId}_${userId}`;

export const MAX_ATOMIC_TRANSFER_USERS = 250;

export type TransferMemberItemStatus = 'transferred' | 'failed';

export interface TransferMemberItemResult {
  userId: string;
  sourceMemberId: string | null;
  targetMemberId: string | null;
  status: TransferMemberItemStatus;
  reason: string;
}

export interface TransferMembersResult {
  peran: ClassMemberRole;
  sourceClassId: string;
  sourceClassName: string;
  targetClassId: string;
  targetClassName: string;
  mataKuliahId: string | null;
  requestedCount: number;
  transferredCount: number;
  failedCount: number;
  transferredUserIds: string[];
  error: string | null;
  items: TransferMemberItemResult[];
}

export interface TransferPlanEntry {
  userId: string;
  sourceMemberId: string;
  targetMemberId: string;
  reactivateTarget: boolean;
}

export interface TransferValidationInput {
  peran: ClassMemberRole;
  sourceClass: PracticumClass | null;
  targetClass: PracticumClass | null;
  sourceClassId: string;
  targetClassId: string;
  userIds: readonly string[];
  sourceMembersByUserId: ReadonlyMap<string, ClassMember>;
  targetMembersByUserId: ReadonlyMap<string, ClassMember>;
}

export interface TransferValidationOutput {
  ok: boolean;
  entries: TransferPlanEntry[];
  failures: TransferMemberItemResult[];
  summaryError: string | null;
}

export function uniqueIds(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

function failAll(input: TransferValidationInput, userIds: string[], reason: string): TransferValidationOutput {
  const safe = (classId: string, uid: string) =>
    classId && !classId.includes('/') && !uid.includes('/') ? classMemberId(classId, uid) : null;
  return {
    ok: false,
    entries: [],
    failures: userIds.map((userId) => ({
      userId,
      sourceMemberId: safe(input.sourceClassId, userId),
      targetMemberId: safe(input.targetClassId, userId),
      status: 'failed',
      reason,
    })),
    summaryError: reason,
  };
}

/**
 * Validasi murni pemindahan anggota antar kelas.
 * Praktikan & Asprak hanya boleh pindah ke kelas dengan mata kuliah yang sama;
 * praktikan juga harus pada periode yang sama.
 */
export function validateTransfer(input: TransferValidationInput): TransferValidationOutput {
  const sourceId = input.sourceClassId.trim();
  const targetId = input.targetClassId.trim();
  const userIds = uniqueIds(input.userIds);

  if (!sourceId || sourceId.includes('/')) return failAll(input, userIds, 'ID kelas asal tidak valid.');
  if (!targetId || targetId.includes('/')) return failAll(input, userIds, 'ID kelas tujuan tidak valid.');
  if (sourceId === targetId) return failAll(input, userIds, 'Kelas asal dan tujuan tidak boleh sama.');
  if (userIds.length === 0) return failAll(input, [], 'Pilih minimal 1 anggota untuk dipindahkan.');
  if (userIds.length > MAX_ATOMIC_TRANSFER_USERS) {
    return failAll(
      input,
      userIds,
      `Maksimal ${MAX_ATOMIC_TRANSFER_USERS} anggota per pemindahan (dipilih ${userIds.length}).`,
    );
  }
  if (!input.sourceClass) return failAll(input, userIds, `Kelas asal "${sourceId}" tidak ditemukan.`);
  if (!input.targetClass) return failAll(input, userIds, `Kelas tujuan "${targetId}" tidak ditemukan.`);

  const roleLabel = input.peran === 'praktikan' ? 'Praktikan' : 'Asprak';
  if (input.sourceClass.mataKuliahId !== input.targetClass.mataKuliahId) {
    return failAll(
      input,
      userIds,
      `${roleLabel} hanya bisa dipindah ke kelas dengan mata kuliah yang sama (${input.sourceClass.kode} → ${input.targetClass.kode}).`,
    );
  }
  if (input.peran === 'praktikan' && input.sourceClass.periode !== input.targetClass.periode) {
    return failAll(input, userIds, 'Praktikan hanya bisa dipindah ke kelas pada periode yang sama.');
  }

  const entries: TransferPlanEntry[] = [];
  const failures: TransferMemberItemResult[] = [];
  for (const userId of userIds) {
    const sourceMemberId = classMemberId(sourceId, userId);
    const targetMemberId = classMemberId(targetId, userId);
    const fail = (reason: string) =>
      failures.push({ userId, sourceMemberId, targetMemberId, status: 'failed', reason });

    if (userId.includes('/')) {
      failures.push({ userId, sourceMemberId: null, targetMemberId: null, status: 'failed', reason: 'ID pengguna tidak valid.' });
      continue;
    }
    const source = input.sourceMembersByUserId.get(userId);
    const target = input.targetMembersByUserId.get(userId);
    if (!source) fail('Tidak terdaftar di kelas asal.');
    else if (!source.aktif) fail('Keanggotaan di kelas asal sudah tidak aktif.');
    else if (source.peran !== input.peran) fail(`Peran di kelas asal adalah ${source.peran}, bukan ${input.peran}.`);
    else if (target?.aktif) fail(`Sudah terdaftar aktif di kelas tujuan sebagai ${target.peran}.`);
    else entries.push({ userId, sourceMemberId, targetMemberId, reactivateTarget: Boolean(target && !target.aktif) });
  }

  if (failures.length > 0) {
    return {
      ok: false,
      entries: [],
      failures,
      summaryError: `${failures.length} anggota gagal divalidasi: ${failures[0].reason}`,
    };
  }
  return { ok: true, entries, failures: [], summaryError: null };
}
