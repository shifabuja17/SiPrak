import { auth } from '@/lib/firebase';

export interface SessionScheduleCandidate {
  classId: string;
  sessionId?: string;
  waktuMulai: Date;
  waktuSelesai: Date;
}

function apiBaseUrl(): string {
  const configured =
    process.env.EXPO_PUBLIC_SCHEDULE_API_URL?.trim() ||
    process.env.EXPO_PUBLIC_PAYMENT_API_URL?.trim() ||
    '';
  const url = configured.replace(/\/+$/, '');
  if (!url) {
    throw new Error(
      'Layanan validasi jadwal belum dikonfigurasi. Isi EXPO_PUBLIC_SCHEDULE_API_URL dengan URL backend SiPrak.',
    );
  }
  return url;
}

/**
 * Meminta backend tepercaya memeriksa bentrok sesi lintas kelas. Pemeriksaan dilakukan
 * di backend karena Asprak tidak memiliki izin membaca daftar anggota kelas lain.
 */
export async function assertNoPraktikanSessionConflict(
  candidates: readonly SessionScheduleCandidate[],
): Promise<void> {
  if (candidates.length === 0) return;
  const user = auth.currentUser;
  if (!user) throw new Error('Sesi login berakhir. Masuk ulang sebelum menyimpan jadwal.');

  const token = await user.getIdToken();
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/api/schedule/validate-session`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        candidates: candidates.map((candidate) => ({
          classId: candidate.classId,
          ...(candidate.sessionId ? { sessionId: candidate.sessionId } : {}),
          waktuMulai: candidate.waktuMulai.toISOString(),
          waktuSelesai: candidate.waktuSelesai.toISOString(),
        })),
      }),
    });
  } catch {
    throw new Error(
      'Tidak dapat terhubung ke backend SiPrak untuk memeriksa bentrok jadwal. Jalankan backend lokal atau periksa koneksi.',
    );
  }

  const data = (await response.json().catch(() => null)) as
    | { ok?: boolean; message?: string; error?: string }
    | null;
  if (!response.ok || data?.ok !== true) {
    throw new Error(data?.message ?? 'Validasi bentrok jadwal gagal. Sesi tidak disimpan.');
  }
}
