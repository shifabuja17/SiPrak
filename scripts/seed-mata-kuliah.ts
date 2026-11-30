/**
 * Mengisi koleksi `mataKuliah` di Cloud Firestore dari Kurikulum 2024 (S1 Informatika).
 *
 * Hanya membuat / memperbarui dokumen mata kuliah di bawah ini. TIDAK menghapus dokumen
 * apa pun dan tidak menyentuh koleksi lain, sehingga aman dijalankan ulang (idempoten).
 * Field kebijakan yang mungkin ditambahkan nanti (mis. gracePeriodMenit, nominalDenda)
 * tidak ditimpa karena penulisan memakai merge.
 *
 * ID dokumen = kode mata kuliah, mis. `mataKuliah/MIK1624301`.
 *
 * Pemakaian (dari root proyek):
 *   npx tsx scripts/seed-mata-kuliah.ts --key ../siprak-service-account.json
 *
 * Tanpa `--apply` script hanya menampilkan rencana (dry run, tidak menulis apa pun).
 * Tambahkan `--apply` untuk benar-benar menulis ke Firestore.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cert, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

import { MATA_KULIAH_2024 as MATA_KULIAH, validateMataKuliahSeed } from './data/mata-kuliah-2024';

const COLLECTION = 'mataKuliah';

function readArg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<void> {
  validateMataKuliahSeed(MATA_KULIAH);
  const apply = process.argv.includes('--apply');

  console.log(`${apply ? 'APPLY' : 'DRY RUN'}: ${MATA_KULIAH.length} dokumen ke koleksi "${COLLECTION}"\n`);
  console.table(
    MATA_KULIAH.map(({ no, kode, nama, singkatan, sks, semester }) => ({ no, kode, nama, singkatan, sks, semester })),
  );

  if (!apply) {
    console.log('\nTidak ada yang ditulis. Jalankan ulang dengan --key <service-account.json> --apply.');
    return;
  }

  const keyPath = readArg('--key');
  if (!keyPath) throw new Error('Wajib menyertakan --key <path service account JSON>.');
  const serviceAccount = JSON.parse(readFileSync(resolve(keyPath), 'utf8')) as ServiceAccount;

  initializeApp({ credential: cert(serviceAccount) });
  const db = getFirestore();

  const refs = MATA_KULIAH.map((item) => db.collection(COLLECTION).doc(item.kode));
  const existing = await db.getAll(...refs);
  const batch = db.batch();
  let created = 0;

  MATA_KULIAH.forEach((item, index) => {
    const isNew = !existing[index].exists;
    if (isNew) created += 1;
    batch.set(
      refs[index],
      {
        kode: item.kode,
        nama: item.nama,
        namaInggris: item.namaInggris,
        singkatan: item.singkatan,
        sks: item.sks,
        semester: item.semester,
        jenis: item.jenis,
        kurikulum: 2024,
        updatedAt: FieldValue.serverTimestamp(),
        ...(isNew ? { createdAt: FieldValue.serverTimestamp() } : {}),
      },
      { merge: true },
    );
  });

  await batch.commit();
  console.log(`\nSelesai: ${created} dibuat, ${MATA_KULIAH.length - created} diperbarui.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
