/**
 * Model data akademik SiPrak (struktur Sprint 4 final):
 *
 *   mataKuliah/{kodeMK}              kebijakan denda per mata kuliah
 *   laboratories/{labId}             RUANGAN fisik: lokasi, koordinat, radius presensi
 *   classes/{classId}                kelas praktikum: mata kuliah + kelas + ruangan + jadwal
 *   classMembers/{classId}_{uid}     anggota kelas: praktikan / asprak
 *   sessions/{classId}_P{nn}         pertemuan; kebijakan denda dibekukan saat dibuka
 *   assistantSessionLocks/{uid}      lock agar satu asisten hanya membuka satu sesi aktif
 */

export const COLLECTIONS = {
  mataKuliah: 'mataKuliah',
  rooms: 'laboratories',
  classes: 'classes',
  classMembers: 'classMembers',
  sessions: 'sessions',
  assistantSessionLocks: 'assistantSessionLocks',
} as const;

export interface MataKuliah {
  kode: string;
  nama: string;
  namaInggris: string;
  singkatan: string;
  sks: number;
  semester: number;
  /** Toleransi keterlambatan (menit) dan denda per keterlambatan (Rupiah); null = belum diatur. */
  gracePeriodMenit: number | null;
  nominalDenda: number | null;
}

/** Ruangan praktikum (dokumen `laboratories`). */
export interface Room {
  id: string;
  nama: string;
  lokasi: string;
  lat: number;
  lng: number;
  radius: number;
}

export interface Jadwal {
  /** 1 = Senin ... 7 = Minggu. */
  hari: number;
  /** "13:00" (WIB). */
  jamMulai: string;
  jamSelesai: string;
}

export interface PracticumClass {
  id: string;
  /** Mis. "2026/2027-Ganjil". */
  periode: string;
  mataKuliahId: string;
  /** Mis. "E2", "D1". */
  kelas: string;
  /** Mis. "SO-E2"; unik dalam satu periode. */
  kode: string;
  /** Ruangan (`laboratories/{labId}`). */
  labId: string;
  jadwal: Jadwal | null;
}

export type ClassMemberRole = 'praktikan' | 'asprak';

export interface ClassMember {
  id: string;
  classId: string;
  userId: string;
  peran: ClassMemberRole;
  aktif: boolean;
  transferredFrom: string | null;
  transferredTo: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export type SessionStatus = 'dijadwalkan' | 'dibuka' | 'ditutup';

export interface Session {
  id: string;
  classId: string;
  /** Ruangan, disalin dari kelas (dipakai rules radius presensi). */
  labId: string;
  pertemuanKe: number;
  materi: string;
  waktuMulai: Date | null;
  waktuSelesai: Date | null;
  /** Tanggal jadwal reguler yang digantikan sesi ini; tetap sama saat Asprak memindahkan sesi. */
  occurrenceDate: Date | null;
  status: SessionStatus;
  /** Dibekukan dari mata kuliah saat sesi dibuka. */
  gracePeriodMenit: number | null;
  nominalDenda: number | null;
  openedAt: Date | null;
  openedBy: string | null;
  closedAt: Date | null;
  closedBy: string | null;
  catatan: string;
  hasAttendance: boolean;
  createdBy: string | null;
  createdAt: Date | null;
}

export const HARI_LABEL = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'] as const;
