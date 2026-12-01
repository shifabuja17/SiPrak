/**
 * FR-19 s.d. FR-24 — Pemicu notifikasi untuk tiga peristiwa aplikasi.
 *
 * Fungsi di sini dipanggil SETELAH data peristiwa berhasil disimpan ke Firestore
 * (buka sesi, ubah jadwal/sesi, keputusan izin). Semuanya:
 * - tidak pernah melempar error, sehingga gagal kirim tidak membatalkan aksi Asisten;
 * - mengembalikan `NotificationDispatchResult` agar UI bisa menampilkan status yang jujur.
 */
import { describeSession } from '@/features/academic/services/session-service';

import { sendExpoPush } from './expo-push-sender';
import { saveToInbox } from './notification-inbox';
import { getClassAsprakUids, getMemberUidsOfClasses } from './notification-recipients';
import { getTokensForUids, removeInvalidTokens } from './push-token-service';
import type { NotificationDispatchResult, NotificationPayload } from '../types';

function emptyResult(
  status: NotificationDispatchResult['status'],
  extra: Partial<NotificationDispatchResult> = {},
): NotificationDispatchResult {
  return {
    status,
    recipientCount: 0,
    tokenCount: 0,
    acceptedCount: 0,
    failedCount: 0,
    ...extra,
  };
}

function failedResult(reason: string): NotificationDispatchResult {
  return emptyResult('failed', { reason });
}

function readText(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : fallback;
}

/** Mengirim `payload` ke seluruh perangkat milik `uids`. */
async function dispatch(
  uids: string[],
  payload: NotificationPayload,
  options: { push?: boolean } = {},
): Promise<NotificationDispatchResult> {
  const uniqueUids = [...new Set(uids)];

  if (uniqueUids.length === 0) {
    return emptyResult('no_recipients');
  }

  // Riwayat notifikasi di aplikasi; tetap tersimpan walau push gagal dikirim.
  try {
    await saveToInbox(uniqueUids, payload);
  } catch (error) {
    console.warn('Gagal menyimpan riwayat notifikasi:', error);
  }

  // Praktikan tidak boleh membaca token perangkat orang lain: cukup riwayat notifikasi.
  if (options.push === false) {
    return emptyResult('sent', { recipientCount: uniqueUids.length });
  }

  let recipients;
  try {
    recipients = await getTokensForUids(uniqueUids);
  } catch (error) {
    console.warn('Gagal membaca token perangkat:', error);
    return failedResult('Data perangkat penerima tidak dapat dibaca. Periksa koneksi internet.');
  }

  if (recipients.length === 0) {
    return emptyResult('no_tokens', { recipientCount: uniqueUids.length });
  }

  const outcome = await sendExpoPush(recipients, payload);

  if (outcome.invalid.length > 0) {
    // Best-effort; kegagalan pembersihan tidak mengubah hasil pengiriman.
    void removeInvalidTokens(outcome.invalid);
  }

  const tokenCount = outcome.accepted + outcome.failed;
  const status: NotificationDispatchResult['status'] =
    outcome.accepted === 0 ? 'failed' : outcome.failed === 0 ? 'sent' : 'partial';

  return {
    status,
    recipientCount: uniqueUids.length,
    tokenCount,
    acceptedCount: outcome.accepted,
    failedCount: outcome.failed,
    ...(outcome.reason ? { reason: outcome.reason } : {}),
  };
}

// ==========================================
// FR-19 — SESI DIBUKA
// ==========================================

export async function notifySessionOpened(
  sessionId: string,
): Promise<NotificationDispatchResult> {
  try {
    const info = await describeSession(sessionId);
    if (!info) {
      return failedResult('Data sesi tidak ditemukan untuk dikirimkan notifikasi.');
    }
    const memberUids = info.session.classId ? await getMemberUidsOfClasses([info.session.classId]) : [];
    const practicumName = info.practicumName;
    const moduleTitle = info.meeting;
    const place = info.roomName;

    return await dispatch(memberUids, {
      type: 'session_opened',
      title: 'Sesi praktikum dibuka',
      body: `${practicumName}${moduleTitle ? ` — ${moduleTitle}` : ''} di ${place} sudah dibuka. Segera lakukan presensi.`,
      data: { sessionId },
    });
  } catch (error) {
    console.warn('Notifikasi pembukaan sesi gagal:', error);
    return failedResult('Notifikasi pembukaan sesi gagal diproses.');
  }
}

// ==========================================
// FR-20 — JADWAL / SESI BERUBAH
// ==========================================

export interface ScheduleChangeNotice {
  /** Kelas yang terdampak (kelas lama + baru jika kelas diganti). */
  classIds: string[];
  practicumName: string;
  /** Ringkasan perubahan, satu butir per baris. */
  changes: string[];
  sessionId?: string;
  scheduleId?: string;
}

export async function notifyScheduleChanged(
  notice: ScheduleChangeNotice,
): Promise<NotificationDispatchResult> {
  try {
    const memberUids = await getMemberUidsOfClasses(notice.classIds);

    return await dispatch(memberUids, {
      type: 'schedule_changed',
      title: 'Jadwal praktikum berubah',
      body: `${readText(notice.practicumName, 'Praktikum')}: ${notice.changes.join('; ')}.`,
      data: {
        ...(notice.sessionId ? { sessionId: notice.sessionId } : {}),
        ...(notice.scheduleId ? { scheduleId: notice.scheduleId } : {}),
      },
    });
  } catch (error) {
    console.warn('Notifikasi perubahan jadwal gagal:', error);
    return failedResult('Notifikasi perubahan jadwal gagal diproses.');
  }
}

// ==========================================
// FR-21 & FR-22 — KEPUTUSAN IZIN
// ==========================================

export async function notifyLeaveDecision(input: {
  uid: string;
  sessionId: string;
  decision: 'diterima' | 'ditolak';
}): Promise<NotificationDispatchResult> {
  try {
    let practicumName = 'praktikum';
    try {
      const info = await describeSession(input.sessionId);
      if (info) practicumName = `${info.practicumName} (${info.meeting})`;
    } catch {
      // Nama praktikum hanya pelengkap pesan; notifikasi tetap dikirim tanpanya.
    }

    const accepted = input.decision === 'diterima';

    return await dispatch([input.uid], {
      type: accepted ? 'leave_accepted' : 'leave_rejected',
      title: accepted ? 'Pengajuan izin diterima' : 'Pengajuan izin ditolak',
      body: accepted
        ? `Pengajuan izin untuk ${practicumName} diterima oleh Asisten.`
        : `Pengajuan izin untuk ${practicumName} ditolak oleh Asisten.`,
      data: { sessionId: input.sessionId },
    });
  } catch (error) {
    console.warn('Notifikasi keputusan izin gagal:', error);
    return failedResult('Notifikasi keputusan izin gagal diproses.');
  }
}

// ==========================================
// STATUS KEHADIRAN DIUBAH ASPRAK
// ==========================================

const ATTENDANCE_LABEL: Record<string, string> = {
  hadir: 'Hadir',
  izin: 'Izin',
  tidak_hadir: 'Tidak Hadir',
  alpa: 'Tidak Hadir',
};

export async function notifyAttendanceUpdated(input: {
  uid: string;
  sessionId: string;
  status: string;
}): Promise<NotificationDispatchResult> {
  try {
    const info = await describeSession(input.sessionId);
    const what = info ? `${info.practicumName} (${info.meeting})` : 'sesi praktikum';
    const label = ATTENDANCE_LABEL[input.status] ?? input.status;
    return await dispatch([input.uid], {
      type: 'attendance_updated',
      title: 'Status kehadiran diperbarui',
      body: `Kehadiranmu di ${what} diubah menjadi ${label} oleh Asisten Praktikum.`,
      data: { sessionId: input.sessionId },
    });
  } catch (error) {
    console.warn('Notifikasi perubahan kehadiran gagal:', error);
    return failedResult('Notifikasi perubahan kehadiran gagal diproses.');
  }
}

// ==========================================
// MASUK KELAS BARU (TAMBAH / PINDAH ANGGOTA)
// ==========================================

export async function notifyClassJoined(input: {
  uids: string[];
  role: 'praktikan' | 'asprak';
  className: string;
  moved?: boolean;
}): Promise<NotificationDispatchResult> {
  try {
    const suffix = input.role === 'asprak' ? ' sebagai Asisten Praktikum' : '';
    return await dispatch(input.uids, {
      type: 'class_joined',
      title: input.moved ? 'Kelas praktikum dipindahkan' : 'Kelas praktikum baru',
      body: input.moved
        ? `Kamu dipindahkan ke kelas ${input.className}${suffix}.`
        : `Kamu ditambahkan ke kelas ${input.className}${suffix}.`,
      data: { role: input.role },
    });
  } catch (error) {
    console.warn('Notifikasi kelas baru gagal:', error);
    return failedResult('Notifikasi kelas baru gagal diproses.');
  }
}

// ==========================================
// PENGAJUAN IZIN BARU (UNTUK ASPRAK)
// ==========================================

export async function notifyLeaveSubmitted(input: {
  sessionId: string;
  praktikanName: string;
}): Promise<NotificationDispatchResult> {
  try {
    const info = await describeSession(input.sessionId);
    if (!info?.session.classId) return emptyResult('no_recipients');
    const asprakUids = await getClassAsprakUids(info.session.classId);
    return await dispatch(
      asprakUids,
      {
        type: 'leave_submitted',
        title: 'Pengajuan izin baru',
        body: `${readText(input.praktikanName, 'Praktikan')} mengajukan izin untuk ${info.practicumName} (${info.meeting}).`,
        data: { sessionId: input.sessionId },
      },
      { push: false },
    );
  } catch (error) {
    console.warn('Notifikasi pengajuan izin gagal:', error);
    return failedResult('Notifikasi pengajuan izin gagal diproses.');
  }
}

// ==========================================
// TAGIHAN DENDA BARU (PRAKTIKAN TERLAMBAT)
// ==========================================

function rupiah(amount: number): string {
  return `Rp${Math.round(amount).toLocaleString('id-ID')}`;
}

/**
 * Dikirim oleh aplikasi Praktikan sendiri tepat setelah presensi terlambat menghasilkan
 * tagihan: riwayat notifikasi + push ke perangkatnya (token milik sendiri boleh dibaca).
 */
export async function notifyFineCreated(input: {
  uid: string;
  fineId: string;
  sessionId: string;
  amount: number;
}): Promise<NotificationDispatchResult> {
  try {
    let what = 'sesi praktikum';
    try {
      const info = await describeSession(input.sessionId);
      if (info) what = `${info.practicumName} (${info.meeting})`;
    } catch {
      // Nama sesi hanya pelengkap pesan.
    }
    return await dispatch([input.uid], {
      type: 'fine_created',
      title: 'Tagihan denda baru',
      body: `Kamu terlambat presensi di ${what}. Denda ${rupiah(input.amount)} bisa dibayar dari halaman Tagihan.`,
      data: { fineId: input.fineId, sessionId: input.sessionId },
    });
  } catch (error) {
    console.warn('Notifikasi tagihan baru gagal:', error);
    return failedResult('Notifikasi tagihan baru gagal diproses.');
  }
}
