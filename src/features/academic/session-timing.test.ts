import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isSessionOverdue, sessionOpenBlockReason } from './session-timing';

const start = new Date('2026-11-30T06:00:00Z'); // 13:00 WIB
const end = new Date('2026-11-30T08:00:00Z'); // 15:00 WIB

test('sesi hanya bisa dibuka di dalam jam sesi', () => {
  const times = { waktuMulai: start, waktuSelesai: end };
  assert.match(sessionOpenBlockReason(times, new Date('2026-11-30T05:59:00Z')) ?? '', /baru bisa dibuka mulai .* pukul 13:00 WIB/);
  assert.equal(sessionOpenBlockReason(times, start), null);
  assert.equal(sessionOpenBlockReason(times, new Date('2026-11-30T07:59:59Z')), null);
  assert.match(sessionOpenBlockReason(times, end) ?? '', /sudah lewat/);
  assert.match(sessionOpenBlockReason({ waktuMulai: null, waktuSelesai: null }, start) ?? '', /belum punya jadwal/);
});

test('sesi dibuka yang lewat jam selesai perlu ditutup', () => {
  assert.equal(isSessionOverdue({ status: 'dibuka', waktuSelesai: end }, end.getTime()), true);
  assert.equal(isSessionOverdue({ status: 'dibuka', waktuSelesai: end }, end.getTime() - 1), false);
  assert.equal(isSessionOverdue({ status: 'ditutup', waktuSelesai: end }, end.getTime() + 1), false);
  assert.equal(isSessionOverdue({ status: 'dibuka', waktuSelesai: null }, end.getTime() + 1), false);
});
