import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createClassBulkSchema, parseHari, parseJam } from './class-bulk-schema';

const rooms = [{ id: 'lab-b-informatika', nama: 'Lab B Informatika' }];

test('hari & jam fleksibel', () => {
  assert.equal(parseHari('Senin'), 1);
  assert.equal(parseHari("jum'at"), 5);
  assert.equal(parseHari('7'), 7);
  assert.equal(parseHari('Senen'), null);
  assert.equal(parseJam('7.30'), '07:30');
  assert.equal(parseJam('13:00'), '13:00');
  assert.equal(parseJam('25:00'), null);
});

test('baris valid memetakan ruangan dan kode duplikat', () => {
  const schema = createClassBulkSchema('PPK', rooms);
  const raw = { kelas: 'd1', ruangan: 'lab b informatika', hari: 'Senin', jamMulai: '13:00', jamSelesai: '15:30' };
  const out = schema.parseRow(raw);
  assert.deepEqual(out.data, { kelas: 'D1', labId: 'lab-b-informatika', jadwal: { hari: 1, jamMulai: '13:00', jamSelesai: '15:30' } });
  assert.equal(schema.getDuplicateKey(raw, out.data), 'PPK-D1');
});

test('jadwal kosong boleh, ruangan salah & jam terbalik ditolak', () => {
  const schema = createClassBulkSchema('PPK', rooms);
  assert.equal(schema.parseRow({ kelas: 'E2', ruangan: 'Lab B Informatika' }).data?.jadwal, null);
  assert.equal(schema.parseRow({ kelas: 'E2', ruangan: 'Lab Z' }).data, null);
  assert.equal(schema.parseRow({ kelas: 'E2', ruangan: 'Lab B Informatika', hari: '1', jamMulai: '15:00', jamSelesai: '13:00' }).data, null);
});
