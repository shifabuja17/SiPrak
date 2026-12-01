/**
 * Uji penyusun rencana migrasi dengan data contoh (tanpa Firestore).
 *   npx tsx --test scripts/migration/plan.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MATA_KULIAH_2024 } from '../data/mata-kuliah-2024';
import { buildPlan, parseKelas, parseModule, parseScheduleText, type Snapshot } from './plan';

const ts = (iso: string) => ({ toMillis: () => new Date(iso).getTime() });

const snapshot: Snapshot = {
  laboratories: [
    // Titik lokasi Sprint 3 (tanpa mata kuliah) -> ruangan.
    { id: 'lab-d-informatika', data: { name: 'Lab D Informatika', latitude: -7.0485, longitude: 110.4381, radius: 50 } },
    { id: 'lab-gedung-ap', data: { name: 'Lab Gedung AP', latitude: -7.0502, longitude: 110.4410, radius: 40 } },
    // Lab kelompok Sprint 4 (P1).
    { id: 'g1', data: { nama: 'Sistem Operasi E2', mataKuliahId: 'SO', lokasi: 'Lab Gedung AP', lat: -7.05021, lng: 110.44101, radius: 40, gracePeriodMenit: 10, nominalDenda: 5000 } },
    { id: 'g2', data: { nama: 'Lab PPK D1', mataKuliahId: 'Pengembangan Platform Khusus', lokasi: 'Lab D', lat: -7.0485, lng: 110.4381, radius: 50, gracePeriodMenit: 15, nominalDenda: 10000 } },
    { id: 'g3', data: { nama: 'Kelas Misterius', mataKuliahId: 'XYZ', lokasi: 'Gedung Baru', lat: -7.06, lng: 110.45, radius: 30 } },
  ],
  labMembers: [
    { id: 'g1_u1', data: { labId: 'g1', userId: 'u1', peran: 'praktikan', aktif: true } },
    { id: 'g1_a1', data: { labId: 'g1', userId: 'a1', peran: 'asprak', aktif: true } },
    { id: 'g2_u2', data: { labId: 'g2', userId: 'u2', peran: 'praktikan', aktif: true, transferredFrom: 'g1' } },
  ],
  classes: [
    // Kelas lama Sprint 2-3 dengan kode sama -> digabung ke kelas dari g1.
    { id: 'old1', data: { nama: 'Praktikum Sistem Operasi', kode: 'SO-E2', createdBy: 'a1' }, members: [{ id: 'u1', data: { uid: 'u1' } }, { id: 'u3', data: { uid: 'u3' } }] },
    // Kelas lama tanpa lab kelompok -> jadi kelas sendiri, ruangan dari jadwal.
    { id: 'old2', data: { nama: 'Basis Data', kode: 'BD-C1', createdBy: 'a2' }, members: [] },
  ],
  schedules: [
    { id: 's1', data: { classId: 'old1', labId: 'lab-gedung-ap', scheduleTime: 'Senin, 13:00 - 15:00 WIB' } },
    { id: 's2', data: { classId: 'old2', labId: 'lab-d-informatika', scheduleTime: 'Rabu, 08.00-10.00' } },
  ],
  sessions: [
    { id: 'x1', data: { classId: 'old1', labId: 'g1', moduleTitle: 'Pertemuan 5: Thread di Linux', waktuMulai: ts('2026-11-23T06:00:00Z'), waktuSelesai: ts('2026-11-23T08:00:00Z'), status: 'ditutup' } },
    { id: 'x2', data: { classId: 'old1', labId: 'lab-gedung-ap', moduleTitle: 'Pengenalan Shell', waktuMulai: ts('2026-11-09T06:00:00Z'), waktuSelesai: ts('2026-11-09T08:00:00Z'), status: 'ditutup' } },
    { id: 'x3', data: { classId: 'old1', labId: 'g1', moduleTitle: 'Modul 5: Ulangan', waktuMulai: ts('2026-11-30T06:00:00Z'), waktuSelesai: ts('2026-11-30T08:00:00Z'), status: 'dijadwalkan' } },
    { id: 'x4', data: { classId: 'hilang', labId: 'tidak-ada', moduleTitle: 'Pertemuan 1' } },
  ],
  leaveRequests: [{ id: 'x1_u1', data: { uid: 'u1', sessionId: 'x1', status: 'diterima' } }],
  fines: [{ id: 'x1_u1', data: { userId: 'u1', sessionId: 'x1', labId: 'g1', nominal: 5000, status: 'belum_dibayar' } }],
  payments: [{ id: 'order-1', data: { fineId: 'x1_u1', userId: 'u1' } }],
  users: [
    { id: 'a1', data: { role: 'asisten' } },
    { id: 'a2', data: { role: 'ASISTEN' } },
    { id: 'l1', data: { role: 'aslab' } },
    { id: 'u1', data: { role: 'PRAKTIKAN' } },
    { id: 'u2', data: { role: 'praktikan' } },
    { id: 'x', data: { role: 'dosen' } },
  ],
  pushTokens: [{ id: 'a1', data: { role: 'ASPRAK' } }],
};

test('parser kecil', () => {
  assert.equal(parseKelas('Sistem Operasi E2'), 'E2');
  assert.equal(parseKelas('Lab PPK D1'), 'D1');
  assert.equal(parseKelas('SO-E2'), 'E2');
  assert.deepEqual(parseModule('Pertemuan 5: Thread di Linux'), { pertemuanKe: 5, materi: 'Thread di Linux' });
  assert.deepEqual(parseModule('Modul 6: Penjadwalan Proses'), { pertemuanKe: 6, materi: 'Penjadwalan Proses' });
  assert.deepEqual(parseModule('Regresi'), { pertemuanKe: null, materi: 'Regresi' });
  assert.deepEqual(parseScheduleText('Rabu, 08.00-10.00'), { hari: 3, jamMulai: '08:00', jamSelesai: '10:00' });
});

test('rencana migrasi dari data contoh', () => {
  const plan = buildPlan(snapshot, MATA_KULIAH_2024, '2026/2027-Ganjil', new Date('2026-12-01T00:00:00Z'));

  // Ruangan: 2 titik lama dipakai ulang; g1 & g2 menempel ke titik terdekat; g3 jadi ruangan baru.
  assert.deepEqual(plan.rooms.map((r) => r.id).sort(), ['lab-d-informatika', 'lab-gedung-ap', 'ruang-gedung-baru']);

  const so = plan.classes.find((c) => c.kode === 'SO-E2');
  assert.ok(so);
  assert.equal(so.id, '2026-2027-ganjil_so-e2');
  assert.equal(so.mataKuliahId, 'MIK1624301');
  assert.equal(so.labId, 'lab-gedung-ap');
  assert.deepEqual(so.jadwal, { hari: 1, jamMulai: '13:00', jamSelesai: '15:00' });
  assert.deepEqual(so.sourceOldClassIds, ['old1']);

  const ppk = plan.classes.find((c) => c.kode === 'PPK-D1');
  assert.equal(ppk?.labId, 'lab-d-informatika');

  const bd = plan.classes.find((c) => c.kode === 'BD-C1');
  assert.equal(bd?.labId, 'lab-d-informatika');
  assert.deepEqual(bd?.jadwal, { hari: 3, jamMulai: '08:00', jamSelesai: '10:00' });

  // Kebijakan denda mata kuliah dari lab kelompok.
  assert.deepEqual(plan.mataKuliah.find((m) => m.kode === 'MIK1624301'), { kode: 'MIK1624301', gracePeriodMenit: 10, nominalDenda: 5000 });

  // Anggota: labMembers + members kelas lama (u1 tidak dobel), transfer dipetakan ke kelas.
  const soMembers = plan.classMembers.filter((m) => m.classId === so.id).map((m) => `${m.userId}:${m.peran}`).sort();
  assert.deepEqual(soMembers, ['a1:asprak', 'u1:praktikan', 'u3:praktikan']);
  // Kelas lama tanpa labMembers: pembuatnya jadi Asprak pengampu.
  assert.deepEqual(plan.classMembers.filter((m) => m.classId === bd?.id).map((m) => `${m.userId}:${m.peran}`), ['a2:asprak']);
  assert.equal(plan.classMembers.find((m) => m.userId === 'u2')?.transferredFrom, so.id);

  // Sesi: P05 dipakai x1; x3 (ganda) & x2 (tanpa nomor) diberi nomor bebas; x4 tidak terpetakan.
  const ids = Object.fromEntries(plan.sessions.map((s) => [s.oldId, s.newId]));
  assert.equal(ids.x1, '2026-2027-ganjil_so-e2_P05');
  assert.equal(ids.x2, '2026-2027-ganjil_so-e2_P01');
  assert.equal(ids.x3, '2026-2027-ganjil_so-e2_P02');
  assert.equal(ids.x4, undefined);
  const x1 = plan.sessions.find((s) => s.oldId === 'x1');
  assert.equal(x1?.materi, 'Thread di Linux');
  assert.equal(x1?.gracePeriodMenit, 10);

  // Izin, denda, pembayaran ikut kunci sesi baru.
  assert.deepEqual(plan.leaveRequests[0], { oldId: 'x1_u1', newId: '2026-2027-ganjil_so-e2_P05_u1', sessionId: '2026-2027-ganjil_so-e2_P05', classId: so.id, labId: 'lab-gedung-ap' });
  assert.equal(plan.fines[0].newId, '2026-2027-ganjil_so-e2_P05_u1');
  assert.deepEqual(plan.payments[0], { id: 'order-1', oldFineId: 'x1_u1', newFineId: '2026-2027-ganjil_so-e2_P05_u1' });

  // Masalah yang wajib dicek manusia.
  const errors = plan.issues.filter((i) => i.level === 'error').map((i) => i.where);
  assert.ok(errors.includes('laboratories/g3'), 'mata kuliah XYZ harus dilaporkan');
  assert.ok(errors.includes('sessions/x4'), 'sesi tanpa kelas harus dilaporkan');

  // Role: asisten/ASISTEN -> asprak, huruf besar -> kecil; role lain tidak disentuh.
  assert.deepEqual(
    plan.roles.map((r) => `${r.collection}/${r.id}:${r.from}->${r.to}`),
    ['users/a1:asisten->asprak', 'users/a2:ASISTEN->asprak', 'users/u1:PRAKTIKAN->praktikan', 'pushTokens/a1:ASPRAK->asprak'],
  );
  assert.ok(plan.issues.some((i) => i.where === 'users/x'), 'role tidak dikenal harus dilaporkan');

  // Cleanup hanya menyasar data lama.
  assert.deepEqual(plan.cleanup.groupLabIds, ['g1', 'g2', 'g3']);
  assert.deepEqual(plan.cleanup.sessionIds.sort(), ['x1', 'x2', 'x3']);
});
