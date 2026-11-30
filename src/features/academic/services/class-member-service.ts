import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryConstraint,
  type Unsubscribe,
} from 'firebase/firestore';

import { authErrorMessage } from '@/context/AuthContext';
import {
  BULK_MAX_ROWS,
  buildUsersLookupMap,
  matchUserAccount,
  normalizeCanonicalUserRole,
  type BulkAsprakItem,
  type BulkPraktikanItem,
  type BulkReviewRow,
  type CanonicalUserRole,
  type LookupUserRecord,
  type UserMatchIdentifier,
  type UsersLookupMap,
} from '@/features/bulk';
import { db } from '@/lib/firebase';

import { classMemberId, mapClass, mapClassMember } from '../mappers';
import {
  MAX_ATOMIC_TRANSFER_USERS,
  uniqueIds,
  validateTransfer,
  type TransferMemberItemResult,
  type TransferMembersResult,
} from '../transfer-core';
import { COLLECTIONS, type ClassMember, type ClassMemberRole } from '../types';

export { MAX_ATOMIC_TRANSFER_USERS, type TransferMemberItemResult, type TransferMembersResult };

const USERS = 'users';

function toError(error: unknown): Error {
  if ((error as { code?: string })?.code) return new Error(authErrorMessage(error));
  if (error instanceof Error && error.message.trim()) return error;
  return new Error('Terjadi kesalahan saat memproses anggota kelas.');
}

function assertId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.includes('/')) throw new Error(`${label} tidak valid.`);
  return value.trim();
}

function firstString(...values: unknown[]): string {
  for (const value of values) if (typeof value === 'string' && value.trim()) return value.trim();
  return '';
}

function mapUser(uid: string, data: DocumentData): LookupUserRecord | null {
  const role = normalizeCanonicalUserRole(data.role);
  if (!role) return null;
  return {
    uid,
    nama: firstString(data.nama, data.name, data.displayName),
    email: firstString(data.email).toLowerCase(),
    nim: firstString(data.nim) || null,
    role,
    rawRole: firstString(data.role) || undefined,
  };
}

const byUser = (a: ClassMember, b: ClassMember) => a.userId.localeCompare(b.userId);

// ==========================================
// PENGGUNA
// ==========================================

export async function loadUsersLookupMap(roleFilter?: CanonicalUserRole): Promise<UsersLookupMap> {
  try {
    const snapshot = await getDocs(collection(db, USERS));
    const records = snapshot.docs
      .map((item) => mapUser(item.id, item.data()))
      .filter((item): item is LookupUserRecord => item !== null && (!roleFilter || item.role === roleFilter));
    return buildUsersLookupMap(records);
  } catch (error) {
    throw toError(error);
  }
}

/** Mencari akun berdasarkan uid/email/NIM dan memastikan role-nya sesuai. */
export async function findUserByIdentifier(
  identifier: UserMatchIdentifier,
  expectedRole?: CanonicalUserRole,
): Promise<LookupUserRecord> {
  const uid = identifier.userId?.trim() ?? '';
  const email = identifier.email?.trim().toLowerCase() ?? '';
  const nim = identifier.nim?.trim() ?? '';
  if (!uid && !email && !nim) throw new Error('Minimal userId, email, atau NIM harus diisi.');

  try {
    const candidates: LookupUserRecord[] = [];
    const push = (id: string, data: DocumentData) => {
      const mapped = mapUser(id, data);
      if (mapped) candidates.push(mapped);
    };
    if (uid) {
      const snap = await getDoc(doc(db, USERS, uid));
      if (snap.exists()) push(snap.id, snap.data());
    }
    if (email) (await getDocs(query(collection(db, USERS), where('email', '==', email)))).forEach((item) => push(item.id, item.data()));
    if (nim) (await getDocs(query(collection(db, USERS), where('nim', '==', nim)))).forEach((item) => push(item.id, item.data()));

    const result = matchUserAccount(identifier, buildUsersLookupMap(candidates), expectedRole);
    if (!result.user) throw new Error(result.errors[0] ?? 'Akun pengguna tidak ditemukan.');
    return result.user;
  } catch (error) {
    throw toError(error);
  }
}

// ==========================================
// BACA KEANGGOTAAN
// ==========================================

export async function getClassMember(classId: string, userId: string): Promise<ClassMember | null> {
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.classMembers, classMemberId(classId, userId)));
    return snap.exists() ? mapClassMember(snap.id, snap.data()) : null;
  } catch (error) {
    throw toError(error);
  }
}

function subscribeMembers(
  constraints: QueryConstraint[],
  onData: (members: ClassMember[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, COLLECTIONS.classMembers), ...constraints),
    (snapshot) => onData(snapshot.docs.map((item) => mapClassMember(item.id, item.data())).sort(byUser)),
    (error) => onError(toError(error)),
  );
}

/** Semua anggota aktif (dasbor Aslab). */
export function subscribeAllActiveClassMembers(
  onData: (members: ClassMember[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return subscribeMembers([where('aktif', '==', true)], onData, onError);
}

/** Anggota aktif satu kelas, opsional per peran. */
export function subscribeActiveClassMembers(
  classId: string,
  onData: (members: ClassMember[]) => void,
  onError: (error: Error) => void,
  peran?: ClassMemberRole,
): Unsubscribe {
  const constraints = [where('classId', '==', assertId(classId, 'ID kelas')), where('aktif', '==', true)];
  if (peran) constraints.push(where('peran', '==', peran));
  return subscribeMembers(constraints, onData, onError);
}

/** Keanggotaan aktif milik satu pengguna (kelas yang diampu / diikuti). */
export function subscribeMembershipsByUser(
  userId: string,
  onData: (members: ClassMember[]) => void,
  onError: (error: Error) => void,
  peran?: ClassMemberRole,
): Unsubscribe {
  const constraints = [where('userId', '==', assertId(userId, 'ID pengguna')), where('aktif', '==', true)];
  if (peran) constraints.push(where('peran', '==', peran));
  return subscribeMembers(constraints, onData, onError);
}

export async function getActiveMembershipsByUser(userId: string, peran?: ClassMemberRole): Promise<ClassMember[]> {
  const constraints = [where('userId', '==', assertId(userId, 'ID pengguna')), where('aktif', '==', true)];
  if (peran) constraints.push(where('peran', '==', peran));
  try {
    const snapshot = await getDocs(query(collection(db, COLLECTIONS.classMembers), ...constraints));
    return snapshot.docs.map((item) => mapClassMember(item.id, item.data()));
  } catch (error) {
    throw toError(error);
  }
}

export async function getActiveClassMembers(classId: string, peran?: ClassMemberRole): Promise<ClassMember[]> {
  const constraints = [where('classId', '==', assertId(classId, 'ID kelas')), where('aktif', '==', true)];
  if (peran) constraints.push(where('peran', '==', peran));
  try {
    const snapshot = await getDocs(query(collection(db, COLLECTIONS.classMembers), ...constraints));
    return snapshot.docs.map((item) => mapClassMember(item.id, item.data())).sort(byUser);
  } catch (error) {
    throw toError(error);
  }
}

// ==========================================
// TAMBAH ANGGOTA
// ==========================================

const ACCOUNT_ROLE: Record<ClassMemberRole, CanonicalUserRole> = { praktikan: 'PRAKTIKAN', asprak: 'ASPRAK' };

async function addSingleMember(classId: string, userId: string, peran: ClassMemberRole): Promise<ClassMember> {
  const validClassId = assertId(classId, 'ID kelas');
  const validUserId = assertId(userId, 'ID pengguna');
  await findUserByIdentifier({ userId: validUserId }, ACCOUNT_ROLE[peran]);

  const id = classMemberId(validClassId, validUserId);
  const classRef = doc(db, COLLECTIONS.classes, validClassId);
  const memberRef = doc(db, COLLECTIONS.classMembers, id);
  try {
    await runTransaction(db, async (tx) => {
      const [classSnap, memberSnap] = await Promise.all([tx.get(classRef), tx.get(memberRef)]);
      if (!classSnap.exists()) throw new Error('Kelas tidak ditemukan.');
      const existing = memberSnap.exists() ? mapClassMember(memberSnap.id, memberSnap.data()) : null;
      if (existing?.aktif) throw new Error(`Pengguna ini sudah terdaftar aktif sebagai ${existing.peran} di kelas ini.`);
      tx.set(memberRef, {
        classId: validClassId,
        userId: validUserId,
        peran,
        aktif: true,
        transferredFrom: null,
        transferredTo: null,
        createdAt: memberSnap.exists() ? (memberSnap.data().createdAt ?? serverTimestamp()) : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    throw toError(error);
  }
  return {
    id,
    classId: validClassId,
    userId: validUserId,
    peran,
    aktif: true,
    transferredFrom: null,
    transferredTo: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export const addSinglePraktikan = (classId: string, userId: string) => addSingleMember(classId, userId, 'praktikan');
export const addSingleAsprak = (classId: string, userId: string) => addSingleMember(classId, userId, 'asprak');

/** Mengeluarkan anggota dari kelas (soft delete: aktif=false). */
export async function deactivateClassMember(classId: string, userId: string): Promise<void> {
  const ref = doc(db, COLLECTIONS.classMembers, classMemberId(assertId(classId, 'ID kelas'), assertId(userId, 'ID pengguna')));
  try {
    await updateDoc(ref, { aktif: false, updatedAt: serverTimestamp() });
  } catch (error) {
    throw toError(error);
  }
}

export interface BulkMemberItemResult {
  rowIndex: number;
  userId: string | null;
  memberId: string | null;
  nama: string;
  email: string;
  status: 'saved' | 'skipped' | 'failed';
  reason: string;
}

export interface BulkInsertMembersResult {
  classId: string;
  peran: ClassMemberRole;
  totalProcessed: number;
  savedCount: number;
  skippedCount: number;
  failedCount: number;
  savedMemberIds: string[];
  batchError: string | null;
  items: BulkMemberItemResult[];
}

async function bulkInsertMembers<T extends BulkPraktikanItem | BulkAsprakItem>(
  classId: string,
  peran: ClassMemberRole,
  rows: readonly BulkReviewRow<T>[],
): Promise<BulkInsertMembersResult> {
  const validClassId = assertId(classId, 'ID kelas');
  const skipped: BulkMemberItemResult[] = [];
  const accepted: { rowIndex: number; userId: string; nama: string; email: string }[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    const nama = (row.raw.nama ?? row.data?.nama ?? '').trim() || `Baris #${row.rowIndex}`;
    const email = (row.raw.email ?? row.data?.email ?? '').trim();
    const skip = (reason: string, userId: string | null = null) =>
      skipped.push({ rowIndex: row.rowIndex, userId, memberId: null, nama, email, status: 'skipped', reason });

    if (row.status !== 'accepted' || row.errors.length > 0 || !row.data) {
      skip(row.errors.length > 0 ? row.errors.join('; ') : 'Baris ditolak (Denied).', row.data?.userId ?? null);
      continue;
    }
    const uid = row.data.userId.trim();
    if (!uid) skip('ID pengguna tidak valid.');
    else if (seen.has(uid)) skip('Duplikat pengguna dalam daftar.', uid);
    else {
      seen.add(uid);
      accepted.push({ rowIndex: row.rowIndex, userId: uid, nama: row.data.nama, email: row.data.email });
    }
  }

  if (accepted.length === 0) throw new Error('Tidak ada baris valid berstatus Accepted untuk disimpan.');
  if (accepted.length > BULK_MAX_ROWS) throw new Error(`Maksimal ${BULK_MAX_ROWS} baris per unggahan.`);

  const existing = new Map<string, { aktif: boolean; peran: ClassMemberRole; createdAt: unknown }>();
  try {
    const [classSnap, membersSnap] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.classes, validClassId)),
      getDocs(query(collection(db, COLLECTIONS.classMembers), where('classId', '==', validClassId))),
    ]);
    if (!classSnap.exists()) throw new Error('Kelas tidak ditemukan.');
    membersSnap.forEach((item) => {
      const mapped = mapClassMember(item.id, item.data());
      existing.set(mapped.userId, { aktif: mapped.aktif, peran: mapped.peran, createdAt: item.data().createdAt ?? null });
    });
  } catch (error) {
    throw toError(error);
  }

  for (const candidate of accepted) {
    const found = existing.get(candidate.userId);
    if (found?.aktif) {
      throw new Error(`Baris #${candidate.rowIndex} (${candidate.nama}) sudah terdaftar aktif sebagai ${found.peran}.`);
    }
  }

  const batch = writeBatch(db);
  const writes = accepted.map((candidate) => {
    const memberId = classMemberId(validClassId, candidate.userId);
    batch.set(doc(db, COLLECTIONS.classMembers, memberId), {
      classId: validClassId,
      userId: candidate.userId,
      peran,
      aktif: true,
      transferredFrom: null,
      transferredTo: null,
      createdAt: existing.get(candidate.userId)?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ...candidate, memberId };
  });

  const finish = (status: 'saved' | 'failed', reason: string, batchError: string | null): BulkInsertMembersResult => {
    const items = [
      ...writes.map((entry) => ({
        rowIndex: entry.rowIndex,
        userId: entry.userId,
        memberId: status === 'saved' ? entry.memberId : null,
        nama: entry.nama,
        email: entry.email,
        status,
        reason,
      })),
      ...skipped,
    ].sort((a, b) => a.rowIndex - b.rowIndex);
    return {
      classId: validClassId,
      peran,
      totalProcessed: rows.length,
      savedCount: status === 'saved' ? writes.length : 0,
      skippedCount: skipped.length,
      failedCount: status === 'failed' ? writes.length : 0,
      savedMemberIds: status === 'saved' ? writes.map((entry) => entry.memberId) : [],
      batchError,
      items,
    };
  };

  try {
    await batch.commit();
    return finish('saved', `Berhasil disimpan sebagai ${peran} aktif.`, null);
  } catch (error) {
    const message = toError(error).message;
    return finish('failed', `Penyimpanan dibatalkan: ${message}`, message);
  }
}

export const bulkInsertPraktikan = (classId: string, rows: readonly BulkReviewRow<BulkPraktikanItem>[]) =>
  bulkInsertMembers(classId, 'praktikan', rows);
export const bulkInsertAsprak = (classId: string, rows: readonly BulkReviewRow<BulkAsprakItem>[]) =>
  bulkInsertMembers(classId, 'asprak', rows);

// ==========================================
// PEMINDAHAN ANGGOTA
// ==========================================

async function transferMembers(
  sourceClassId: string,
  targetClassId: string,
  userIds: readonly string[],
  peran: ClassMemberRole,
): Promise<TransferMembersResult> {
  const sourceId = sourceClassId.trim();
  const targetId = targetClassId.trim();
  const ids = uniqueIds(userIds);
  const base = {
    peran,
    sourceClassId: sourceId,
    sourceClassName: sourceId,
    targetClassId: targetId,
    targetClassName: targetId,
    mataKuliahId: null as string | null,
    requestedCount: ids.length,
    transferredUserIds: [] as string[],
  };
  const failed = (items: TransferMemberItemResult[], error: string | null): TransferMembersResult => ({
    ...base,
    transferredCount: 0,
    failedCount: items.length,
    error,
    items,
  });

  const canRead =
    sourceId && targetId && !sourceId.includes('/') && !targetId.includes('/') && sourceId !== targetId &&
    ids.length > 0 && ids.length <= MAX_ATOMIC_TRANSFER_USERS;
  if (!canRead) {
    const early = validateTransfer({
      peran,
      sourceClass: null,
      targetClass: null,
      sourceClassId: sourceId,
      targetClassId: targetId,
      userIds: ids,
      sourceMembersByUserId: new Map(),
      targetMembersByUserId: new Map(),
    });
    return failed(early.failures, early.summaryError);
  }

  try {
    const memberRef = (classId: string, uid: string) => doc(db, COLLECTIONS.classMembers, classMemberId(classId, uid));
    const [sourceSnap, targetSnap, sourceMembers, targetMembers] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.classes, sourceId)),
      getDoc(doc(db, COLLECTIONS.classes, targetId)),
      Promise.all(ids.map((uid) => getDoc(memberRef(sourceId, uid)))),
      Promise.all(ids.map((uid) => getDoc(memberRef(targetId, uid)))),
    ]);
    const sourceClass = sourceSnap.exists() ? mapClass(sourceSnap.id, sourceSnap.data()) : null;
    const targetClass = targetSnap.exists() ? mapClass(targetSnap.id, targetSnap.data()) : null;
    base.sourceClassName = sourceClass?.kode ?? sourceId;
    base.targetClassName = targetClass?.kode ?? targetId;
    base.mataKuliahId = sourceClass?.mataKuliahId ?? null;

    const toMap = (snaps: typeof sourceMembers) => {
      const map = new Map<string, ClassMember>();
      snaps.forEach((snap) => {
        if (snap.exists()) {
          const mapped = mapClassMember(snap.id, snap.data());
          map.set(mapped.userId, mapped);
        }
      });
      return map;
    };
    const targetCreatedAt = new Map<string, unknown>();
    targetMembers.forEach((snap) => {
      if (snap.exists()) targetCreatedAt.set(String(snap.data().userId), snap.data().createdAt ?? null);
    });

    const plan = validateTransfer({
      peran,
      sourceClass,
      targetClass,
      sourceClassId: sourceId,
      targetClassId: targetId,
      userIds: ids,
      sourceMembersByUserId: toMap(sourceMembers),
      targetMembersByUserId: toMap(targetMembers),
    });
    if (!plan.ok) return failed(plan.failures, plan.summaryError);

    const batch = writeBatch(db);
    for (const entry of plan.entries) {
      batch.update(doc(db, COLLECTIONS.classMembers, entry.sourceMemberId), {
        aktif: false,
        transferredTo: targetId,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, COLLECTIONS.classMembers, entry.targetMemberId), {
        classId: targetId,
        userId: entry.userId,
        peran,
        aktif: true,
        transferredFrom: sourceId,
        transferredTo: null,
        createdAt: targetCreatedAt.get(entry.userId) ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    return {
      ...base,
      transferredCount: plan.entries.length,
      failedCount: 0,
      transferredUserIds: plan.entries.map((entry) => entry.userId),
      error: null,
      items: plan.entries.map((entry) => ({
        userId: entry.userId,
        sourceMemberId: entry.sourceMemberId,
        targetMemberId: entry.targetMemberId,
        status: 'transferred',
        reason: entry.reactivateTarget
          ? 'Dipindahkan (keanggotaan lama di kelas tujuan diaktifkan kembali).'
          : 'Dipindahkan ke kelas tujuan.',
      })),
    };
  } catch (error) {
    const message = toError(error).message;
    return failed(
      ids.map((uid) => ({
        userId: uid,
        sourceMemberId: classMemberId(sourceId, uid),
        targetMemberId: classMemberId(targetId, uid),
        status: 'failed',
        reason: `Pemindahan gagal: ${message}`,
      })),
      message,
    );
  }
}

/** Praktikan hanya bisa pindah ke kelas dengan mata kuliah & periode sama. */
export const transferPraktikan = (sourceClassId: string, targetClassId: string, userIds: readonly string[]) =>
  transferMembers(sourceClassId, targetClassId, userIds, 'praktikan');
/** Asprak boleh pindah ke kelas mana pun; sesi lama tidak diubah. */
export const transferAsprak = (sourceClassId: string, targetClassId: string, userIds: readonly string[]) =>
  transferMembers(sourceClassId, targetClassId, userIds, 'asprak');

// ==========================================
// TARGET KELAS (layar tambah & pindah anggota)
// ==========================================

/** Ringkasan kelas untuk dropdown tujuan; `nama` sudah siap tampil. */
export interface ClassTarget {
  id: string;
  kode: string;
  /** "PPK-D1 · Pemrograman Perangkat Kompak". */
  nama: string;
  mataKuliahId: string;
  periode: string;
  /** Nama ruangan. */
  lokasi: string;
}

export async function getClassTargets(): Promise<ClassTarget[]> {
  try {
    const [classes, mataKuliah, rooms] = await Promise.all([
      getDocs(collection(db, COLLECTIONS.classes)),
      getDocs(collection(db, COLLECTIONS.mataKuliah)),
      getDocs(collection(db, COLLECTIONS.rooms)),
    ]);
    const mkName = new Map(mataKuliah.docs.map((item) => [item.id, firstString(item.data().nama) || item.id]));
    const roomName = new Map(rooms.docs.map((item) => [item.id, firstString(item.data().nama, item.data().name) || item.id]));
    return classes.docs
      .map((item) => {
        const kelas = mapClass(item.id, item.data());
        return {
          id: kelas.id,
          kode: kelas.kode,
          nama: `${kelas.kode} · ${mkName.get(kelas.mataKuliahId) ?? kelas.mataKuliahId}`,
          mataKuliahId: kelas.mataKuliahId,
          periode: kelas.periode,
          lokasi: roomName.get(kelas.labId) ?? '',
        };
      })
      .sort((a, b) => a.kode.localeCompare(b.kode, 'id'));
  } catch (error) {
    throw toError(error);
  }
}

/** Semua keanggotaan satu kelas (aktif & nonaktif). */
export async function getClassMembersForClass(classId: string): Promise<ClassMember[]> {
  try {
    const snapshot = await getDocs(
      query(collection(db, COLLECTIONS.classMembers), where('classId', '==', assertId(classId, 'ID kelas'))),
    );
    return snapshot.docs.map((item) => mapClassMember(item.id, item.data())).sort(byUser);
  } catch (error) {
    throw toError(error);
  }
}

/**
 * Praktikan aktif di kelas lain dengan mata kuliah & periode yang sama,
 * untuk mencegah satu praktikan masuk dua kelas pada satu mata kuliah.
 */
export async function getActiveCourseClassMembers(target: Pick<ClassTarget, 'id' | 'mataKuliahId' | 'periode'>): Promise<ClassMember[]> {
  if (!target.mataKuliahId) return [];
  try {
    const siblings = await getDocs(
      query(collection(db, COLLECTIONS.classes), where('mataKuliahId', '==', target.mataKuliahId)),
    );
    const ids = siblings.docs
      .map((item) => mapClass(item.id, item.data()))
      .filter((kelas) => kelas.id !== target.id && kelas.periode === target.periode)
      .map((kelas) => kelas.id);
    const lists = await Promise.all(ids.map((id) => getActiveClassMembers(id, 'praktikan')));
    return lists.flat();
  } catch (error) {
    throw toError(error);
  }
}

/** Versi real-time `getClassTargets` (gabungan kelas, mata kuliah, ruangan). */
export function subscribeAllClassTargets(
  onData: (targets: ClassTarget[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  let classes: DocumentData[] | null = null;
  let mkName: Map<string, string> | null = null;
  let roomName: Map<string, string> | null = null;
  const emit = () => {
    if (!classes || !mkName || !roomName) return;
    const names = { mk: mkName, room: roomName };
    onData(
      classes
        .map((item) => {
          const kelas = mapClass(item.id, item.data);
          return {
            id: kelas.id,
            kode: kelas.kode,
            nama: `${kelas.kode} · ${names.mk.get(kelas.mataKuliahId) ?? kelas.mataKuliahId}`,
            mataKuliahId: kelas.mataKuliahId,
            periode: kelas.periode,
            lokasi: names.room.get(kelas.labId) ?? '',
          };
        })
        .sort((a, b) => a.kode.localeCompare(b.kode, 'id')),
    );
  };
  const fail = (error: Error) => onError(toError(error));
  const unsubscribers = [
    onSnapshot(collection(db, COLLECTIONS.classes), (snap) => {
      classes = snap.docs.map((item) => ({ id: item.id, data: item.data() }));
      emit();
    }, fail),
    onSnapshot(collection(db, COLLECTIONS.mataKuliah), (snap) => {
      mkName = new Map(snap.docs.map((item) => [item.id, firstString(item.data().nama) || item.id]));
      emit();
    }, fail),
    onSnapshot(collection(db, COLLECTIONS.rooms), (snap) => {
      roomName = new Map(snap.docs.map((item) => [item.id, firstString(item.data().nama, item.data().name) || item.id]));
      emit();
    }, fail),
  ];
  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}
