/** Status sesi praktikum (sama dengan field `status` dokumen `sessions`). */
export type SessionStatus = 'dijadwalkan' | 'dibuka' | 'ditutup';

/** Presensi yang sudah diformat untuk tampilan. */
export interface AttendanceRecord {
  uid: string;
  nama: string;
  waktu: string;
}

/** Sesi siap tampil untuk halaman Asprak (lihat assistant-sessions-context). */
export interface PracticumSession {
  id: string;
  /** Kelas pemilik sesi (untuk rekap kehadiran per peserta). */
  classId?: string;
  practicumName: string;
  moduleTitle: string;
  classRoom: string;
  labId?: string | null;
  labName?: string | null;
  labRadius?: number | null;
  scheduleTime: string;
  /** Tanggal + jam pertemuan. */
  waktuMulai?: Date | null;
  waktuSelesai?: Date | null;
  status: SessionStatus;
  sessionNote: string;
  attendances: AttendanceRecord[];
}
