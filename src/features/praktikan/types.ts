/**
 * Status sesi praktikum di Cloud Firestore sesuai `firestore.rules`.
 */
export type FirestoreSessionStatus = 'dijadwalkan' | 'dibuka' | 'ditutup';

/** Kelas yang diikuti Praktikan (gabungan `classes` + `mataKuliah` + ruangan). */
export interface PraktikanClass {
  id: string;
  /** Nama mata kuliah. */
  practicumName?: string;
  /** Mis. "D1". */
  className?: string;
  /** "Sistem Operasi E2". */
  name?: string;
  /** Kode kelas, mis. "SO-E2". */
  code?: string;
  /** Nama ruangan. */
  classRoom?: string;
  /** Jadwal tetap, mis. "Senin, 13:00 - 15:00 WIB". */
  description?: string;
  createdAt?: Date | null;
}

/** Sesi praktikum siap tampil untuk modul Praktikan. */
export interface PraktikanSession {
  id: string;
  classId?: string;
  /** Ruangan sesi (`laboratories/{labId}`), dipakai validasi radius presensi. */
  labId?: string;
  /** "Sistem Operasi E2". */
  practicumName: string;
  className?: string;
  /** Kode kelas, mis. "SO-E2". */
  classCode?: string;
  /** "Pertemuan 5: Thread". */
  moduleTitle: string;
  pertemuanKe?: number;
  materi?: string;
  /** Nama ruangan. */
  classRoom: string;
  /** Teks waktu siap tampil; berisi tanggal lengkap bila sesi punya `waktuMulai`. */
  scheduleTime: string;
  waktuMulai?: Date | null;
  waktuSelesai?: Date | null;
  status: FirestoreSessionStatus;
  sessionNote: string;
  /** Kebijakan keterlambatan yang dibekukan saat sesi dibuka; null sebelum dibuka. */
  gracePeriodMenit?: number | null;
  nominalDenda?: number | null;
  createdAt?: Date | null;
  openedAt?: Date | null;
  closedAt?: Date | null;
}

/**
 * Dokumen presensi pada subkoleksi `sessions/{sessionId}/attendance/{uid}`.
 * Field lokasi hanya ada pada presensi berbasis lokasi (Sprint 3).
 */
export interface SessionAttendanceDoc {
  uid: string;
  nama: string;
  waktu: Date | null;
  labId?: string;
  latitude?: number;
  longitude?: number;
  /** Jarak ke titik lokasi saat presensi, dalam meter. */
  jarak?: number;
  isLate?: boolean;
  gracePeriodMenit?: number;
  /** Status diatur Asprak (FR-16); kosong berarti presensi normal lewat QR (hadir). */
  status?: 'hadir' | 'izin' | 'tidak_hadir';
  correctedAt?: Date | null;
  correctedBy?: string | null;
}

/**
 * Status pengajuan izin Praktikan di koleksi `leaveRequests/{requestId}` sesuai `firestore.rules`.
 */
export type LeaveRequestStatus = 'menunggu' | 'diterima' | 'ditolak';

/**
 * Label sentimen yang dihasilkan model EDOM.
 */
export type LeaveAiSentiment = 'positif' | 'netral' | 'negatif';

/**
 * Status ketersediaan analisis sentimen.
 */
export type LeaveAiAnalysisStatus = 'berhasil' | 'tidak_tersedia';

/**
 * Hasil analisis sentimen alasan izin.
 * Model dapat mengembalikan null jika teks tidak dikenali atau terjadi kegagalan.
 */
export type LeaveAiSentimentResult =
  | {
      ok: true;
      sentiment: LeaveAiSentiment;
      reason: null;
    }
  | {
      ok: false;
      sentiment: null;
      reason: string;
    };

/**
 * Dokumen pengajuan izin pada koleksi `leaveRequests/{sessionId}_{uid}`.
 */
export interface LeaveRequestDoc {
  id: string;
  uid: string;
  nama: string | null;
  sessionId: string;
  alasan: string;
  kategoriAI: string | null;
  /** Hasil analisis sentimen. Null atau undefined untuk dokumen lama/tidak tersedia. */
  sentimenAI?: LeaveAiSentiment | null;
  /** Status analisis sentimen. Null atau undefined untuk dokumen lama. */
  statusAnalisisAI?: LeaveAiAnalysisStatus | null;
  status: LeaveRequestStatus;
  createdAt: Date | null;
  reviewedBy?: string | null;
  reviewedAt?: Date | null;
  catatanAsisten?: string | null;
}

/**
 * Input pengiriman pengajuan izin Praktikan sebelum ditulis ke Firestore.
 */
export interface SubmitLeaveRequestInput {
  sessionId: string;
  uid: string;
  nama: string;
  alasan: string;
  kategoriAI?: string | null;
  sentimenAI?: LeaveAiSentiment | null;
  statusAnalisisAI?: LeaveAiAnalysisStatus;
}

/**
 * Hasil klasifikasi kategori alasan izin oleh layanan AI eksternal.
 * Bersifat informasi pendukung dan tidak pernah menentukan keputusan izin.
 */
export type LeaveAiClassificationResult =
  | { ok: true; category: string }
  | { ok: false; category: null; reason: string };

/**
 * Ringkasan hasil pengiriman pengajuan izin termasuk status klasifikasi AI.
 */
export interface SubmitLeaveRequestOutcome {
  ok: boolean;
  aiClassified: boolean;
  kategoriAI: string | null;
  aiWarning: string | null;
  /** Menandakan apakah analisis sentimen berhasil dilakukan. */
  sentimentAnalyzed?: boolean;
  sentimenAI?: LeaveAiSentiment | null;
  sentimentWarning?: string | null;
}
