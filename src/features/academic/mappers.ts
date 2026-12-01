import type { DocumentData } from 'firebase/firestore';

import { readString, toDateOrNull } from '@/features/praktikan/services/firestore-helpers';

import {
  HARI_LABEL,
  type ClassMember,
  type Jadwal,
  type MataKuliah,
  type PracticumClass,
  type Room,
  type Session,
  type SessionStatus,
} from './types';

function readNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function mapMataKuliah(id: string, data: DocumentData): MataKuliah {
  return {
    kode: readString(data.kode) ?? id,
    nama: readString(data.nama) ?? id,
    namaInggris: readString(data.namaInggris) ?? '',
    singkatan: readString(data.singkatan) ?? '',
    sks: readNumber(data.sks) ?? 0,
    semester: readNumber(data.semester) ?? 0,
    gracePeriodMenit: readNumber(data.gracePeriodMenit),
    nominalDenda: readNumber(data.nominalDenda),
  };
}

export function mapRoom(id: string, data: DocumentData): Room {
  return {
    id,
    nama: readString(data.nama) ?? readString(data.name) ?? id,
    lokasi: readString(data.lokasi) ?? '',
    lat: readNumber(data.lat) ?? readNumber(data.latitude) ?? 0,
    lng: readNumber(data.lng) ?? readNumber(data.longitude) ?? 0,
    radius: readNumber(data.radius) ?? 50,
  };
}

export function mapJadwal(value: unknown): Jadwal | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  const hari = readNumber(data.hari);
  const jamMulai = readString(data.jamMulai);
  const jamSelesai = readString(data.jamSelesai);
  if (!hari || hari < 1 || hari > 7 || !jamMulai || !jamSelesai) return null;
  if (!TIME_PATTERN.test(jamMulai) || !TIME_PATTERN.test(jamSelesai)) return null;
  return { hari, jamMulai, jamSelesai };
}

export function mapClass(id: string, data: DocumentData): PracticumClass {
  return {
    id,
    periode: readString(data.periode) ?? '',
    mataKuliahId: readString(data.mataKuliahId) ?? '',
    kelas: readString(data.kelas) ?? '',
    kode: readString(data.kode) ?? id,
    labId: readString(data.labId) ?? '',
    jadwal: mapJadwal(data.jadwal),
  };
}

export function mapClassMember(id: string, data: DocumentData): ClassMember {
  return {
    id,
    classId: readString(data.classId) ?? '',
    userId: readString(data.userId) ?? '',
    peran: data.peran === 'asprak' ? 'asprak' : 'praktikan',
    aktif: data.aktif !== false,
    transferredFrom: readString(data.transferredFrom) ?? null,
    transferredTo: readString(data.transferredTo) ?? null,
    createdAt: toDateOrNull(data.createdAt),
    updatedAt: toDateOrNull(data.updatedAt),
  };
}

function readStatus(value: unknown): SessionStatus {
  return value === 'dibuka' || value === 'ditutup' ? value : 'dijadwalkan';
}

export function mapSession(id: string, data: DocumentData): Session {
  return {
    id,
    classId: readString(data.classId) ?? '',
    labId: readString(data.labId) ?? '',
    pertemuanKe: readNumber(data.pertemuanKe) ?? 0,
    materi: readString(data.materi) ?? '',
    waktuMulai: toDateOrNull(data.waktuMulai),
    waktuSelesai: toDateOrNull(data.waktuSelesai),
    occurrenceDate: toDateOrNull(data.occurrenceDate),
    status: readStatus(data.status),
    gracePeriodMenit: readNumber(data.gracePeriodMenit),
    nominalDenda: readNumber(data.nominalDenda),
    openedAt: toDateOrNull(data.openedAt),
    openedBy: readString(data.openedBy) ?? null,
    closedAt: toDateOrNull(data.closedAt),
    closedBy: readString(data.closedBy) ?? null,
    catatan: readString(data.catatan) ?? '',
    hasAttendance: data.hasAttendance === true,
    createdBy: readString(data.createdBy) ?? null,
    createdAt: toDateOrNull(data.createdAt),
  };
}

// ==========================================
// LABEL TAMPILAN
// ==========================================

/** "Sistem Operasi E2". */
export function classDisplayName(mataKuliah: MataKuliah | undefined, kelas: PracticumClass): string {
  const nama = mataKuliah?.nama ?? kelas.kode;
  return kelas.kelas ? `${nama} ${kelas.kelas}` : nama;
}

/** "Pertemuan 5: Thread di Linux". */
export function meetingTitle(session: Pick<Session, 'pertemuanKe' | 'materi'>): string {
  const prefix = session.pertemuanKe > 0 ? `Pertemuan ${session.pertemuanKe}` : 'Pertemuan';
  return session.materi ? `${prefix}: ${session.materi}` : prefix;
}

/** "Senin, 13:00 - 15:00 WIB". */
export function jadwalLabel(jadwal: Jadwal | null): string {
  if (!jadwal) return 'Jadwal belum diatur';
  return `${HARI_LABEL[jadwal.hari]}, ${jadwal.jamMulai} - ${jadwal.jamSelesai} WIB`;
}

/**
 * Kunci filter mata kuliah dari kode kelas: "PPK-D1" -> "PPK", "SO-E2" -> "SO".
 * Dipakai filter "Kelas" supaya pilihannya per mata kuliah, bukan per kelas.
 */
export function courseKeyFromCode(kode: string | null | undefined): string | null {
  const clean = (kode ?? '').trim();
  if (!clean) return null;
  return clean.replace(/-[^-]+$/, '').toUpperCase() || clean.toUpperCase();
}

/** ID dokumen keanggotaan `{classId}_{uid}`. */
export function classMemberId(classId: string, userId: string): string {
  return `${classId}_${userId}`;
}

/** ID sesi `{classId}_P{nn}`. */
export function sessionId(classId: string, pertemuanKe: number): string {
  return `${classId}_P${String(pertemuanKe).padStart(2, '0')}`;
}

/** Slug periode untuk ID kelas: "2026/2027-Ganjil" -> "2026-2027-ganjil". */
export function periodeSlug(periode: string): string {
  return periode.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** ID kelas `{periode}_{kode}`, sama dengan script migrasi. */
export function classDocId(periode: string, kode: string): string {
  return `${periodeSlug(periode)}_${kode.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

/** Periode berjalan: Agustus–Januari = Ganjil, Februari–Juli = Genap. */
export function currentPeriode(now = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  if (month >= 8) return `${year}/${year + 1}-Ganjil`;
  if (month === 1) return `${year - 1}/${year}-Ganjil`;
  return `${year - 1}/${year}-Genap`;
}
