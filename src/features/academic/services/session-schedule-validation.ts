import { auth } from '@/lib/firebase';

const VALIDATION_TIMEOUT_MS = 20_000;

export interface SessionScheduleCandidate {
  classId: string;
  sessionId?: string;
  /** Ruangan sesi, untuk mencegah dua sesi di ruangan yang sama pada jam beririsan. */
  labId?: string;
  waktuMulai: Date;
  waktuSelesai: Date;
}

export interface ScheduleValidationResponse {
  ok?: boolean;
  message?: string;
  error?: string;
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

export function formatScheduleValidationError(
  status: number,
  ok: boolean,
  data: ScheduleValidationResponse | null,
): string {
  const serverMessage = typeof data?.message === 'string' ? data.message.trim() : '';
  if (serverMessage) {
    return serverMessage;
  }

  if (!ok) {
    if (status === 404) {
      return 'Endpoint validasi jadwal tidak ditemukan di server (HTTP 404). Pastikan backend terbaru sudah di-deploy.';
    }
    if (status === 401 || status === 403) {
      return `Akses ke layanan validasi jadwal ditolak (HTTP ${status}).`;
    }
    if (status === 502 || status === 503 || status === 504) {
      return `Layanan validasi jadwal sementara tidak tersedia (HTTP ${status}). Coba lagi beberapa saat.`;
    }
    return `Layanan validasi jadwal gagal merespons (HTTP ${status}).`;
  }

  return 'Respons layanan validasi jadwal tidak valid. Pastikan URL backend SiPrak sudah benar.';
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
  if (!user) throw new Error('Sesi login berakhir. Masuk ulang sebelum melanjutkan.');

  const baseUrl = apiBaseUrl();
  const token = await user.getIdToken();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), VALIDATION_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/schedule/validate-session`, {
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
          ...(candidate.labId ? { labId: candidate.labId } : {}),
          waktuMulai: candidate.waktuMulai.toISOString(),
          waktuSelesai: candidate.waktuSelesai.toISOString(),
        })),
      }),
      signal: controller.signal,
    });
  } catch (error) {
    const timedOut = controller.signal.aborted || (error instanceof Error && error.name === 'AbortError');
    if (timedOut) {
      throw new Error('Permintaan validasi jadwal melewati batas waktu (timeout). Periksa koneksi lalu coba lagi.');
    }
    throw new Error(
      'Tidak dapat terhubung ke backend SiPrak untuk memeriksa bentrok jadwal. Pastikan server backend aktif dan koneksi stabil.',
    );
  } finally {
    clearTimeout(timeoutId);
  }

  const data = (await response.json().catch(() => null)) as ScheduleValidationResponse | null;
  if (!response.ok || data?.ok !== true) {
    throw new Error(formatScheduleValidationError(response.status, response.ok, data));
  }
}
