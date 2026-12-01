import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validateTransfer } from './transfer-core';
import type { ClassMember, PracticumClass } from './types';

const kelas = (id: string, mk: string, periode = '2026/2027-Ganjil'): PracticumClass => ({
  id, periode, mataKuliahId: mk, kelas: 'D1', kode: id, labId: 'lab-a', jadwal: null,
});
const member = (classId: string, userId: string, peran: 'praktikan' | 'asprak' = 'praktikan', aktif = true): ClassMember => ({
  id: `${classId}_${userId}`, classId, userId, peran, aktif, transferredFrom: null, transferredTo: null, createdAt: null, updatedAt: null,
});

const base = {
  peran: 'praktikan' as const,
  sourceClassId: 'a',
  targetClassId: 'b',
  userIds: ['u1'],
  sourceMembersByUserId: new Map([['u1', member('a', 'u1')]]),
  targetMembersByUserId: new Map<string, ClassMember>(),
};

test('praktikan pindah dalam mata kuliah sama', () => {
  const out = validateTransfer({ ...base, sourceClass: kelas('a', 'PPK'), targetClass: kelas('b', 'PPK') });
  assert.equal(out.ok, true);
  assert.equal(out.entries[0].targetMemberId, 'b_u1');
});

test('praktikan & asprak ditolak beda mata kuliah, asprak boleh mata kuliah sama', () => {
  const praktikan = validateTransfer({ ...base, sourceClass: kelas('a', 'PPK'), targetClass: kelas('b', 'SO') });
  assert.equal(praktikan.ok, false);
  const asprakBase = {
    ...base,
    peran: 'asprak' as const,
    sourceMembersByUserId: new Map([['u1', member('a', 'u1', 'asprak')]]),
  };
  const beda = validateTransfer({ ...asprakBase, sourceClass: kelas('a', 'PPK'), targetClass: kelas('b', 'SO') });
  assert.equal(beda.ok, false);
  const sama = validateTransfer({ ...asprakBase, sourceClass: kelas('a', 'PPK'), targetClass: kelas('b', 'PPK') });
  assert.equal(sama.ok, true);
});

test('ditolak bila sudah aktif di tujuan atau beda periode', () => {
  const active = validateTransfer({
    ...base,
    targetMembersByUserId: new Map([['u1', member('b', 'u1')]]),
    sourceClass: kelas('a', 'PPK'),
    targetClass: kelas('b', 'PPK'),
  });
  assert.equal(active.ok, false);
  const periode = validateTransfer({ ...base, sourceClass: kelas('a', 'PPK'), targetClass: kelas('b', 'PPK', '2027/2028-Genap') });
  assert.equal(periode.ok, false);
});

test('keanggotaan nonaktif di tujuan diaktifkan kembali', () => {
  const out = validateTransfer({
    ...base,
    targetMembersByUserId: new Map([['u1', member('b', 'u1', 'praktikan', false)]]),
    sourceClass: kelas('a', 'PPK'),
    targetClass: kelas('b', 'PPK'),
  });
  assert.equal(out.entries[0].reactivateTarget, true);
});
