import type { VercelRequest, VercelResponse } from '@vercel/node';

import { requireUser } from '../../lib/auth';
import { db } from '../../lib/firebase';
import { HttpError, handler, jsonBody, sendJson } from '../../lib/http';
import { findPraktikanSessionScheduleConflict, type CandidateSession } from '../../lib/schedule-conflicts';

function parseDate(value: unknown, label: string): Date {
  if (typeof value !== 'string' || !value.trim()) {
    throw new HttpError(400, 'invalid_schedule', `${label} tidak valid.`);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new HttpError(400, 'invalid_schedule', `${label} tidak valid.`);
  return parsed;
}

function parseCandidates(value: unknown): CandidateSession[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) {
    throw new HttpError(400, 'invalid_schedule', 'Kirim 1–100 jadwal sesi untuk diperiksa.');
  }
  return value.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new HttpError(400, 'invalid_schedule', `Jadwal sesi #${index + 1} tidak valid.`);
    }
    const item = raw as Record<string, unknown>;
    const classId = typeof item.classId === 'string' ? item.classId.trim() : '';
    if (!classId || classId.includes('/')) throw new HttpError(400, 'invalid_schedule', 'ID kelas tidak valid.');
    const waktuMulai = parseDate(item.waktuMulai, 'Waktu mulai');
    const waktuSelesai = parseDate(item.waktuSelesai, 'Waktu selesai');
    if (waktuSelesai <= waktuMulai) throw new HttpError(400, 'invalid_schedule', 'Waktu selesai harus setelah waktu mulai.');
    const sessionId = typeof item.sessionId === 'string' && item.sessionId.trim() ? item.sessionId.trim() : undefined;
    if (sessionId?.includes('/')) throw new HttpError(400, 'invalid_schedule', 'ID sesi tidak valid.');
    return { classId, sessionId, waktuMulai, waktuSelesai };
  });
}

async function validateSessionSchedule(req: VercelRequest, res: VercelResponse) {
  const uid = await requireUser(req);
  const body = jsonBody(req);
  const candidates = parseCandidates(body.candidates);
  const classId = candidates[0].classId;
  if (candidates.some((candidate) => candidate.classId !== classId)) {
    throw new HttpError(400, 'invalid_schedule', 'Semua sesi dalam satu pemeriksaan harus berasal dari kelas yang sama.');
  }

  const firestore = db();
  const [classSnap, membershipSnap] = await Promise.all([
    firestore.collection('classes').doc(classId).get(),
    firestore.collection('classMembers').doc(`${classId}_${uid}`).get(),
  ]);
  if (!classSnap.exists) throw new HttpError(404, 'class_not_found', 'Kelas tidak ditemukan.');
  if (!membershipSnap.exists || membershipSnap.get('aktif') !== true || membershipSnap.get('peran') !== 'asprak') {
    throw new HttpError(403, 'forbidden', 'Kamu tidak memiliki akses untuk mengatur sesi kelas ini.');
  }

  const conflict = await findPraktikanSessionScheduleConflict(firestore, candidates);
  if (conflict) {
    const meeting = conflict.pertemuanKe ? `Pertemuan ${conflict.pertemuanKe}` : 'jadwal reguler kelas';
    const start = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(conflict.waktuMulai).replace('.', ':');
    const end = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(conflict.waktuSelesai).replace('.', ':');
    const date = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    }).format(conflict.waktuMulai);
    sendJson(res, 409, {
      error: 'schedule_conflict',
      message: `Jadwal bentrok dengan ${conflict.classLabel}, ${meeting} pada ${date} pukul ${start}–${end} WIB. Ada Praktikan yang terdaftar di kedua kelas tersebut. Pilih waktu lain atau koordinasikan perubahan jadwal kelas terkait.`,
      conflict: {
        classId: conflict.classId,
        classCode: conflict.classCode,
        source: conflict.source,
        sessionId: conflict.sessionId,
        pertemuanKe: conflict.pertemuanKe,
        waktuMulai: conflict.waktuMulai.toISOString(),
        waktuSelesai: conflict.waktuSelesai.toISOString(),
      },
    });
    return;
  }

  sendJson(res, 200, { ok: true });
}

export default handler('POST', validateSessionSchedule, 'Terjadi kesalahan saat memeriksa bentrok jadwal Praktikan.');
