/**
 * Mata kuliah praktikum dari Kurikulum 2024 (S1 Informatika) yang dipakai SiPrak.
 * Nomor urut mengikuti dokumen kurikulum: 1, 2, 10, 18, 19, 20, 24, 25, 26, 27, 28, 29, 31, 34.
 */
export interface MataKuliahSeed {
  /** Nomor urut pada dokumen kurikulum (untuk penelusuran). */
  no: number;
  kode: string;
  nama: string;
  namaInggris: string;
  /** Singkatan untuk kode kelas, mis. "SO" pada "SO-E2". */
  singkatan: string;
  sks: number;
  semester: number;
  jenis: 'wajib' | 'pilihan';
}

export const MATA_KULIAH_2024: MataKuliahSeed[] = [
  { no: 1, kode: 'MIK1624101', nama: 'Dasar Sistem', namaInggris: 'Systems Fundamentals', singkatan: 'DS', sks: 3, semester: 1, jenis: 'wajib' },
  { no: 2, kode: 'MIK1624102', nama: 'Dasar Pemrograman', namaInggris: 'Programming Fundamentals', singkatan: 'DP', sks: 3, semester: 1, jenis: 'wajib' },
  { no: 10, kode: 'MIK1624202', nama: 'Algoritma dan Pemrograman', namaInggris: 'Algorithms and Programming', singkatan: 'ALPRO', sks: 4, semester: 2, jenis: 'wajib' },
  { no: 18, kode: 'MIK1624301', nama: 'Sistem Operasi', namaInggris: 'Operation Systems', singkatan: 'SO', sks: 3, semester: 3, jenis: 'wajib' },
  { no: 19, kode: 'MIK1624302', nama: 'Struktur Data', namaInggris: 'Data Structures', singkatan: 'STRUKDAT', sks: 4, semester: 3, jenis: 'wajib' },
  { no: 20, kode: 'MIK1624303', nama: 'Basis Data', namaInggris: 'Databases', singkatan: 'BD', sks: 4, semester: 3, jenis: 'wajib' },
  { no: 24, kode: 'MIK1624401', nama: 'Jaringan Komputer', namaInggris: 'Computer Network', singkatan: 'JARKOM', sks: 3, semester: 4, jenis: 'wajib' },
  { no: 25, kode: 'MIK1624402', nama: 'Pemrograman Berorientasi Objek', namaInggris: 'Object Oriented Programming', singkatan: 'PBO', sks: 3, semester: 4, jenis: 'wajib' },
  { no: 26, kode: 'MIK1624403', nama: 'Manajemen Basis Data', namaInggris: 'Database Management', singkatan: 'MBD', sks: 3, semester: 4, jenis: 'wajib' },
  { no: 27, kode: 'MIK1624404', nama: 'Analisis dan Strategi Algoritma', namaInggris: 'Algorithms Analysis and Strategies', singkatan: 'ASA', sks: 3, semester: 4, jenis: 'wajib' },
  { no: 28, kode: 'MIK1624405', nama: 'Kecerdasan Buatan', namaInggris: 'Artificial Intelligence', singkatan: 'KB', sks: 3, semester: 4, jenis: 'wajib' },
  { no: 29, kode: 'MIK1624406', nama: 'Grafik dan Teknik Interaktif', namaInggris: 'Graphics and Interactive Techniques', singkatan: 'GTI', sks: 3, semester: 4, jenis: 'wajib' },
  { no: 31, kode: 'MIK1624502', nama: 'Pengembangan Platform Khusus', namaInggris: 'Specialized Platform Development', singkatan: 'PPK', sks: 4, semester: 5, jenis: 'wajib' },
  { no: 34, kode: 'MIK1624505', nama: 'Pembelajaran Mesin', namaInggris: 'Machine Learning', singkatan: 'PM', sks: 3, semester: 5, jenis: 'wajib' },
];

export function validateMataKuliahSeed(list: MataKuliahSeed[]): void {
  const kode = new Set<string>();
  const singkatan = new Set<string>();
  for (const item of list) {
    if (!/^[A-Z]{3}\d{7}$/.test(item.kode)) throw new Error(`Kode tidak valid: ${item.kode}`);
    if (kode.has(item.kode)) throw new Error(`Kode ganda: ${item.kode}`);
    if (singkatan.has(item.singkatan)) throw new Error(`Singkatan ganda: ${item.singkatan}`);
    kode.add(item.kode);
    singkatan.add(item.singkatan);
  }
}
