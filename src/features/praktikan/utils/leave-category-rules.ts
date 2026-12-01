/**
 * Aturan pasti untuk kategori alasan izin, dipakai sebelum & sesudah model AI:
 * - Alasan yang jelas menyebut praktikan sendiri sakit / berobat langsung "Sakit"
 *   (model AI kadang memilih kategori lain untuk alasan sakit).
 * - Keluarga yang sakit tidak dipaksa "Sakit"; model memutuskan (biasanya Urusan Keluarga).
 * - Jawaban model yang bukan nama kategori resmi (mis. "Kesehatan", "Izin Sakit")
 *   dipetakan ke kategori resmi.
 */

export const SICK_CATEGORY = 'Sakit';

/** Kata/frasa yang menunjukkan kondisi sakit atau berobat. */
const ILLNESS_TERMS = [
  'sakit',
  'demam',
  'meriang',
  'flu',
  'pilek',
  'batuk',
  'diare',
  'mencret',
  'muntah',
  'mual',
  'pusing',
  'migrain',
  'vertigo',
  'sesak',
  'asma',
  'tipes',
  'tifus',
  'tipus',
  'dbd',
  'demam berdarah',
  'covid',
  'isoman',
  'cacar',
  'maag',
  'gerd',
  'radang',
  'infeksi',
  'alergi',
  'cedera',
  'patah tulang',
  'terkilir',
  'keseleo',
  'operasi',
  'opname',
  'dirawat',
  'rawat inap',
  'rumah sakit',
  'klinik',
  'puskesmas',
  'dokter',
  'berobat',
  'haid',
  'menstruasi',
  'dismenore',
  'nyeri',
  'kambuh',
  'tidak enak badan',
  'gak enak badan',
  'nggak enak badan',
  'kurang enak badan',
  'kurang sehat',
  'tidak sehat',
  'lemas',
];

/** Penanda bahwa yang sakit adalah orang lain (keluarga), bukan praktikan sendiri. */
const OTHER_PERSON_TERMS = [
  'ibu',
  'ibuk',
  'mama',
  'mamah',
  'bunda',
  'ayah',
  'bapak',
  'papa',
  'papah',
  'adik',
  'adek',
  'kakak',
  'abang',
  'nenek',
  'kakek',
  'eyang',
  'keluarga',
  'orang tua',
  'ortu',
  'saudara',
  'om',
  'tante',
  'paman',
  'bibi',
  'istri',
  'suami',
  'anak saya',
  'teman',
];

/** Frasa penyangkal yang dibuang sebelum mencocokkan, mis. "bukan karena sakit". */
const NEGATED = /\b(tidak|tak|bukan|nggak|ngga|gak|ga|enggak)\s+(karena\s+)?sakit\b/g;

function normalize(text: string): string {
  return ` ${text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()} `;
}

function containsTerm(normalized: string, term: string): boolean {
  return normalized.includes(` ${term} `);
}

/**
 * true bila alasan jelas menyatakan praktikan sendiri sakit / berobat.
 * Menyebut anggota keluarga atau orang lain membuat hasilnya false agar model AI
 * yang memutuskan (mis. "ibu saya dirawat" = Urusan Keluarga).
 */
export function isSelfIllnessReason(reason: string): boolean {
  const text = normalize(reason).replace(NEGATED, ' ');
  const mentionsIllness = ILLNESS_TERMS.some((term) => containsTerm(text, term));
  if (!mentionsIllness) return false;
  return !OTHER_PERSON_TERMS.some((term) => containsTerm(text, term));
}

/** Jawaban model yang bukan nama kategori resmi -> kategori resmi. */
const CATEGORY_ALIASES: Record<string, string> = {
  'sakit': SICK_CATEGORY,
  'izin sakit': SICK_CATEGORY,
  'kesehatan': SICK_CATEGORY,
  'alasan kesehatan': SICK_CATEGORY,
  'medis': SICK_CATEGORY,
  'sick': SICK_CATEGORY,
  'illness': SICK_CATEGORY,
  'health': SICK_CATEGORY,
  'keluarga': 'Urusan Keluarga',
  'akademik': 'Keperluan Akademik',
  'kemahasiswaan': 'Kegiatan Kemahasiswaan',
  'organisasi': 'Kegiatan Kemahasiswaan',
  'transportasi': 'Kendala Teknis/Transportasi',
  'kendala teknis': 'Kendala Teknis/Transportasi',
  'lain lain': 'Lainnya',
  'lain-lain': 'Lainnya',
};

export function categoryAlias(rawCategory: string): string | null {
  return CATEGORY_ALIASES[rawCategory.trim().toLowerCase()] ?? null;
}
