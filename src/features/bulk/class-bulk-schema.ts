import type { BulkFieldSpec, BulkRowParseOutput, BulkValidationSchema } from './types';

/** Satu baris unggahan kelas; mata kuliah & periode dipilih di layar. */
export interface BulkClassItem {
  kelas: string;
  labId: string;
  jadwal: { hari: number; jamMulai: string; jamSelesai: string } | null;
}

export interface BulkClassRoomOption {
  id: string;
  nama: string;
}

const KELAS = /^[A-Z]\d{1,2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const HARI = ['senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu', 'minggu'];

/** "Senin" / "1" -> 1; null bila tidak dikenali. */
export function parseHari(raw: string): number | null {
  const clean = raw.trim().toLowerCase().replace("'", '');
  if (/^[1-7]$/.test(clean)) return Number(clean);
  const index = HARI.indexOf(clean);
  return index >= 0 ? index + 1 : null;
}

/** "7:30" / "07.30" / "0730" -> "07:30". */
export function parseJam(raw: string): string | null {
  const digits = raw.trim().replace(/[^0-9]/g, '');
  const value = digits.length === 3 ? `0${digits[0]}:${digits.slice(1)}` : digits.length === 4 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : '';
  return TIME.test(value) ? value : null;
}

export const CLASS_BULK_REQUIRED_HEADERS: readonly string[] = ['kelas', 'ruangan', 'hari', 'jamMulai', 'jamSelesai'];

export function createClassBulkSchema(
  singkatan: string,
  rooms: readonly BulkClassRoomOption[],
): BulkValidationSchema<BulkClassItem> & { fields: readonly BulkFieldSpec[] } {
  const prefix = singkatan.trim().toUpperCase();
  if (!prefix) throw new Error('Pilih mata kuliah yang punya singkatan terlebih dahulu.');

  const findRoom = (raw: string) => {
    const clean = raw.trim().toLowerCase();
    return rooms.find((room) => room.id.toLowerCase() === clean || room.nama.toLowerCase() === clean) ?? null;
  };

  const fields: BulkFieldSpec[] = [
    {
      key: 'kelas',
      label: 'Kelas',
      required: true,
      placeholder: 'D1',
      validate: (value) => (KELAS.test(value.trim().toUpperCase()) ? null : 'Kelas berupa huruf + angka, mis. D1.'),
    },
    {
      key: 'ruangan',
      label: 'Ruangan',
      required: true,
      placeholder: rooms[0]?.nama ?? 'Lab B Informatika',
      validate: (value) => (findRoom(value) ? null : `Ruangan "${value}" tidak ditemukan.`),
    },
    { key: 'hari', label: 'Hari', required: true, placeholder: 'Senin' },
    { key: 'jamMulai', label: 'Jam Mulai', required: true, placeholder: '13:00' },
    { key: 'jamSelesai', label: 'Jam Selesai', required: true, placeholder: '15:30' },
  ];

  return {
    fields,
    parseRow(raw): BulkRowParseOutput<BulkClassItem> {
      const errors: string[] = [];
      const kelas = (raw.kelas ?? '').trim().toUpperCase();
      if (!KELAS.test(kelas)) errors.push('Kelas berupa huruf + angka, mis. D1.');
      const room = findRoom(raw.ruangan ?? '');
      if (!room) errors.push(`Ruangan "${raw.ruangan ?? ''}" tidak ditemukan.`);

      const hariRaw = (raw.hari ?? '').trim();
      const mulaiRaw = (raw.jamMulai ?? '').trim();
      const selesaiRaw = (raw.jamSelesai ?? '').trim();
      // Jadwal tetap wajib (sama dengan form Tambah Kelas).
      let jadwal: BulkClassItem['jadwal'] = null;
      const hari = parseHari(hariRaw);
      const jamMulai = parseJam(mulaiRaw);
      const jamSelesai = parseJam(selesaiRaw);
      if (!hari) errors.push('Hari wajib diisi: Senin–Minggu atau angka 1–7.');
      if (!jamMulai) errors.push('Jam mulai wajib diisi (HH:MM).');
      if (!jamSelesai) errors.push('Jam selesai wajib diisi (HH:MM).');
      if (jamMulai && jamSelesai && jamSelesai <= jamMulai) errors.push('Jam selesai harus setelah jam mulai.');
      if (hari && jamMulai && jamSelesai) jadwal = { hari, jamMulai, jamSelesai };

      if (errors.length > 0 || !room) return { data: null, errors };
      return { data: { kelas, labId: room.id, jadwal }, errors: [] };
    },
    getDuplicateKey: (raw) => {
      const kelas = (raw.kelas ?? '').trim().toUpperCase();
      return kelas ? `${prefix}-${kelas}` : null;
    },
    duplicateInFileMessage: (_row, first, key) => `Kode ${key} sama dengan baris #${first}.`,
    duplicateInDbMessage: (key) => `Kelas ${key} sudah ada pada periode ini.`,
  };
}
