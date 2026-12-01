import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findOverlappingSession, isSessionOverdue, occurrenceDateInSameWeek, sessionOpenBlockReason } from './session-timing';
import type { Session } from './types';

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


function makeSession(
  id: string,
  start: Date,
  end: Date,
  status: Session['status'] = 'dijadwalkan',
): Session {
  return {
    id,
    classId: `${id}-class`,
    labId: 'lab-a',
    pertemuanKe: 1,
    materi: 'Materi',
    waktuMulai: start,
    waktuSelesai: end,
    occurrenceDate: null,
    status,
    gracePeriodMenit: null,
    nominalDenda: null,
    openedAt: null,
    openedBy: null,
    closedAt: null,
    closedBy: null,
    catatan: '',
    hasAttendance: false,
    createdBy: null,
    createdAt: null,
  };
}

test('jadwal yang bertumpang tindih terdeteksi', () => {
  const existing = makeSession('existing', start, end);
  assert.equal(
    findOverlappingSession(
      { waktuMulai: new Date(start.getTime() + 60 * 60 * 1000), waktuSelesai: new Date(end.getTime() + 60 * 60 * 1000) },
      [existing],
      undefined,
      start.getTime() - 1,
    ),
    existing,
  );
});

test('jadwal berurutan tanpa irisan tidak dianggap bentrok', () => {
  const existing = makeSession('existing', start, end);
  assert.equal(
    findOverlappingSession(
      { waktuMulai: end, waktuSelesai: new Date(end.getTime() + 60 * 60 * 1000) },
      [existing],
      undefined,
      start.getTime() - 1,
    ),
    null,
  );
});

test('jadwal sesi yang sudah ditutup dan sesi yang sedang diedit diabaikan', () => {
  const closed = makeSession('closed', start, end, 'ditutup');
  const edited = makeSession('edited', start, end);
  const candidate = { waktuMulai: start, waktuSelesai: end };
  assert.equal(findOverlappingSession(candidate, [closed], undefined, start.getTime() - 1), null);
  assert.equal(findOverlappingSession(candidate, [edited], 'edited', start.getTime() - 1), null);
});


test('sesi yang jam selesainya sudah lewat tidak memblokir jadwal baru', () => {
  const expired = makeSession('expired', start, end, 'dibuka');
  assert.equal(findOverlappingSession({ waktuMulai: start, waktuSelesai: end }, [expired], undefined, end.getTime()), null);
});


test('tanggal asal sesi mengikuti hari jadwal reguler pada minggu yang sama', () => {
  const reference = new Date(2026, 11, 2, 15, 0, 0); // Rabu, 2 Desember 2026
  const monday = occurrenceDateInSameWeek(reference, { hari: 1, jamMulai: '09:00', jamSelesai: '11:00' });
  const wednesday = occurrenceDateInSameWeek(reference, { hari: 3, jamMulai: '09:00', jamSelesai: '11:00' });
  assert.equal(monday.getFullYear(), 2026);
  assert.equal(monday.getMonth(), 10);
  assert.equal(monday.getDate(), 30);
  assert.equal(wednesday.getDate(), 2);
});
