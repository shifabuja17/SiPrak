/**
 * Migrasi struktur koleksi SiPrak ke model baru:
 *   mataKuliah, laboratories (ruangan), classes (kelas + jadwal), classMembers,
 *   sessions/{classId}_P{nn}, leaveRequests & fines berkunci sesi baru (+ classId).
 *
 * Tiga tahap, masing-masing dijalankan manual dari root proyek:
 *
 * 1) Rencana (hanya membaca Firestore, menulis file JSON):
 *      npx tsx scripts/migrate-structure.ts plan --key <sa.json> --periode "2026/2027-Ganjil"
 *    Periksa scripts/out/migration-plan.json, terutama `issues`. Perbaiki isinya langsung
 *    (mis. mataKuliahId, kelas, labId, jadwal kelas) lalu simpan.
 *
 * 2a) Khusus role (aman kapan saja; aplikasi & rules sudah menerima role baku):
 *      npx tsx scripts/migrate-structure.ts apply --key <sa.json> --only-roles --apply
 *    Mengganti role `asisten` -> `asprak` dan menyeragamkan huruf kecil di users & pushTokens.
 *
 * 2) Terapkan (menulis struktur baru; data lama TIDAK dihapus):
 *      npx tsx scripts/migrate-structure.ts apply --key <sa.json> [--plan <file>] --apply
 *    Tanpa --apply hanya menampilkan jumlah dokumen yang akan ditulis.
 *    Jalankan scripts/seed-mata-kuliah.ts terlebih dahulu.
 *
 * 3) Bersih-bersih (MENGHAPUS data lama; jalankan setelah aplikasi memakai struktur baru):
 *      npx tsx scripts/migrate-structure.ts cleanup --key <sa.json> [--plan <file>] --apply
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { cert, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';

import { MATA_KULIAH_2024 } from './data/mata-kuliah-2024';
import { buildPlan, type MigrationPlan, type RawDoc, type Snapshot } from './migration/plan';

const DEFAULT_PLAN = 'scripts/out/migration-plan.json';

function readArg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function connect(): Firestore {
  const keyPath = readArg('--key');
  if (!keyPath) throw new Error('Wajib menyertakan --key <path service account JSON>.');
  const serviceAccount = JSON.parse(readFileSync(resolve(keyPath), 'utf8')) as ServiceAccount;
  initializeApp({ credential: cert(serviceAccount) });
  return getFirestore();
}

function loadPlan(): MigrationPlan {
  const path = resolve(readArg('--plan') ?? DEFAULT_PLAN);
  const plan = JSON.parse(readFileSync(path, 'utf8')) as MigrationPlan;
  if (plan.version !== 1) throw new Error(`Versi file rencana tidak dikenal: ${path}`);
  return plan;
}

async function readAll(db: Firestore, name: string): Promise<RawDoc[]> {
  const snap = await db.collection(name).get();
  return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
}

// ==========================================
// 1) RENCANA
// ==========================================

async function runPlan(): Promise<void> {
  const periode = readArg('--periode');
  if (!periode) throw new Error('Wajib menyertakan --periode, mis. "2026/2027-Ganjil".');
  const db = connect();

  const classesSnap = await db.collection('classes').get();
  const classes = await Promise.all(
    classesSnap.docs.map(async (d) => {
      const members = await d.ref.collection('members').get();
      return { id: d.id, data: d.data(), members: members.docs.map((m) => ({ id: m.id, data: m.data() })) };
    }),
  );

  const snapshot: Snapshot = {
    laboratories: await readAll(db, 'laboratories'),
    labMembers: await readAll(db, 'labMembers'),
    classes,
    schedules: await readAll(db, 'schedules'),
    sessions: await readAll(db, 'sessions'),
    leaveRequests: await readAll(db, 'leaveRequests'),
    fines: await readAll(db, 'fines'),
    payments: await readAll(db, 'payments'),
    users: await readAll(db, 'users'),
    pushTokens: await readAll(db, 'pushTokens'),
  };

  const plan = buildPlan(snapshot, MATA_KULIAH_2024, periode);
  const out = resolve(readArg('--out') ?? DEFAULT_PLAN);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(plan, null, 2)}\n`, 'utf8');

  console.log(`Data lama: ${snapshot.laboratories.length} lab, ${snapshot.labMembers.length} labMembers, ${classes.length} classes, ${snapshot.schedules.length} schedules, ${snapshot.sessions.length} sessions, ${snapshot.leaveRequests.length} izin, ${snapshot.fines.length} denda, ${snapshot.payments.length} pembayaran.`);
  console.log(`Role    : ${plan.roles.filter((r) => r.collection === 'users').length} users & ${plan.roles.filter((r) => r.collection === 'pushTokens').length} pushTokens diganti ke role baku (${[...new Set(plan.roles.map((r) => `${r.from} -> ${r.to}`))].join(', ') || 'tidak ada'}).`);
  console.log(`Rencana : ${plan.rooms.length} ruangan, ${plan.classes.length} kelas, ${plan.classMembers.length} anggota, ${plan.sessions.length} sesi, ${plan.leaveRequests.length} izin, ${plan.fines.length} denda, ${plan.payments.length} pembayaran diperbarui.`);
  console.table(plan.classes.map((c) => ({ id: c.id, kode: c.kode, mataKuliahId: c.mataKuliahId, labId: c.labId, jadwal: c.jadwal ? `${c.jadwal.hari} ${c.jadwal.jamMulai}-${c.jadwal.jamSelesai}` : '-' })));
  const errors = plan.issues.filter((i) => i.level === 'error');
  console.log(`\n${errors.length} error, ${plan.issues.length - errors.length} peringatan. Rincian di file rencana: ${out}`);
  for (const issue of plan.issues) console.log(`  [${issue.level}] ${issue.where}: ${issue.message}`);
}

// ==========================================
// 2) TERAPKAN
// ==========================================

function assertPlanReady(plan: MigrationPlan): void {
  const problems = plan.classes
    .filter((c) => !c.mataKuliahId || !c.kode || !c.kelas || !c.labId)
    .map((c) => `classes ${c.id}: mataKuliahId/kelas/kode/labId belum lengkap`);
  const roomIds = new Set(plan.rooms.map((r) => r.id));
  for (const c of plan.classes) if (c.labId && !roomIds.has(c.labId)) problems.push(`classes ${c.id}: labId "${c.labId}" tidak ada di rooms`);
  if (problems.length > 0) {
    throw new Error(`File rencana belum siap diterapkan:\n  ${problems.join('\n  ')}`);
  }
}

async function applyRoles(db: Firestore, plan: MigrationPlan): Promise<void> {
  const writer = db.bulkWriter();
  for (const r of plan.roles) {
    writer.update(db.collection(r.collection).doc(r.id), { role: r.to });
  }
  await writer.close();
}

async function runApply(): Promise<void> {
  const plan = loadPlan();
  const apply = process.argv.includes('--apply');

  if (process.argv.includes('--only-roles')) {
    console.log(`${apply ? 'APPLY' : 'DRY RUN'} role: ${plan.roles.length} dokumen.`);
    console.table(plan.roles.map((r) => ({ koleksi: r.collection, dari: r.from, ke: r.to })));
    if (!apply) {
      console.log('Tidak ada yang ditulis. Tambahkan --apply untuk menulis.');
      return;
    }
    await applyRoles(connect(), plan);
    console.log('Selesai. Role sudah diganti; struktur lain tidak disentuh.');
    return;
  }

  assertPlanReady(plan);
  console.log(`${apply ? 'APPLY' : 'DRY RUN'} periode ${plan.periode}: ${plan.mataKuliah.length} mataKuliah, ${plan.rooms.length} ruangan, ${plan.classes.length} kelas, ${plan.classMembers.length} anggota, ${plan.sessions.length} sesi (+presensi), ${plan.leaveRequests.length} izin, ${plan.fines.length} denda, ${plan.payments.length} pembayaran.`);
  if (!apply) {
    console.log('Tidak ada yang ditulis. Tambahkan --apply untuk menulis. Data lama tidak dihapus pada tahap ini.');
    return;
  }

  const db = connect();
  const writer = db.bulkWriter();
  const now = FieldValue.serverTimestamp();

  for (const mk of plan.mataKuliah) {
    const policy: Record<string, unknown> = { updatedAt: now };
    if (mk.gracePeriodMenit !== null) policy.gracePeriodMenit = mk.gracePeriodMenit;
    if (mk.nominalDenda !== null) policy.nominalDenda = mk.nominalDenda;
    writer.set(db.collection('mataKuliah').doc(mk.kode), policy, { merge: true });
  }

  for (const room of plan.rooms) {
    writer.set(
      db.collection('laboratories').doc(room.id),
      { nama: room.nama, lokasi: room.lokasi, lat: room.lat, lng: room.lng, radius: room.radius, updatedAt: now },
      { merge: true },
    );
  }

  for (const c of plan.classes) {
    writer.set(
      db.collection('classes').doc(c.id),
      { periode: c.periode, mataKuliahId: c.mataKuliahId, kelas: c.kelas, kode: c.kode, labId: c.labId, jadwal: c.jadwal, createdAt: now, updatedAt: now },
      { merge: true },
    );
  }

  for (const m of plan.classMembers) {
    writer.set(
      db.collection('classMembers').doc(m.id),
      { classId: m.classId, userId: m.userId, peran: m.peran, aktif: m.aktif, transferredFrom: m.transferredFrom, transferredTo: m.transferredTo, createdAt: now, updatedAt: now },
      { merge: true },
    );
  }

  // Kebijakan mata kuliah per kelas, untuk sesi lama yang sudah dibuka/ditutup.
  const mkByKode = new Map(plan.mataKuliah.map((mk) => [mk.kode, mk]));
  const policyOfClass = new Map(plan.classes.map((c) => [c.id, c.mataKuliahId ? mkByKode.get(c.mataKuliahId) : undefined]));

  // Sesi + subkoleksi presensi (beserta auditLogs) dan token QR.
  for (const s of plan.sessions) {
    const oldRef = db.collection('sessions').doc(s.oldId);
    const old = await oldRef.get();
    if (!old.exists) {
      console.warn(`  lewati: sessions/${s.oldId} sudah tidak ada`);
      continue;
    }
    const d = old.data() ?? {};
    const newRef = db.collection('sessions').doc(s.newId);
    const status = d.status ?? 'dijadwalkan';
    const mkPolicy = status === 'dijadwalkan' ? undefined : policyOfClass.get(s.classId);
    const attendance = await oldRef.collection('attendance').get();
    writer.set(newRef, {
      classId: s.classId,
      labId: s.labId,
      pertemuanKe: s.pertemuanKe,
      materi: s.materi,
      waktuMulai: d.waktuMulai ?? null,
      waktuSelesai: d.waktuSelesai ?? null,
      status,
      // Sesi yang sudah dibuka wajib punya kebijakan beku; ambil dari mata kuliah bila kosong.
      gracePeriodMenit: s.gracePeriodMenit ?? mkPolicy?.gracePeriodMenit ?? null,
      nominalDenda: s.nominalDenda ?? mkPolicy?.nominalDenda ?? null,
      openedAt: d.openedAt ?? d.startedAt ?? null,
      openedBy: d.openedBy ?? null,
      closedAt: d.closedAt ?? null,
      closedBy: d.closedBy ?? null,
      catatan: typeof d.sessionNote === 'string' ? d.sessionNote : '',
      hasAttendance: d.hasAttendance === true || !attendance.empty,
      createdBy: d.createdBy ?? null,
      createdAt: d.createdAt ?? now,
      updatedAt: now,
    });
    for (const a of attendance.docs) {
      writer.set(newRef.collection('attendance').doc(a.id), a.data());
      const logs = await a.ref.collection('auditLogs').get();
      for (const log of logs.docs) writer.set(newRef.collection('attendance').doc(a.id).collection('auditLogs').doc(log.id), log.data());
    }
    const privates = await oldRef.collection('private').get();
    for (const p of privates.docs) writer.set(newRef.collection('private').doc(p.id), p.data());
  }

  for (const r of plan.leaveRequests) {
    const old = await db.collection('leaveRequests').doc(r.oldId).get();
    if (!old.exists) continue;
    writer.set(db.collection('leaveRequests').doc(r.newId), { ...old.data(), sessionId: r.sessionId, classId: r.classId });
  }

  for (const f of plan.fines) {
    const old = await db.collection('fines').doc(f.oldId).get();
    if (!old.exists) continue;
    writer.set(db.collection('fines').doc(f.newId), { ...old.data(), sessionId: f.sessionId, classId: f.classId, labId: f.labId });
  }

  for (const p of plan.payments) {
    writer.update(db.collection('payments').doc(p.id), { fineId: p.newFineId });
  }

  await writer.close();
  await applyRoles(db, plan);
  console.log('Selesai. Struktur baru sudah ditulis; data lama masih ada sampai tahap cleanup.');
}

// ==========================================
// 3) BERSIH-BERSIH
// ==========================================

async function runCleanup(): Promise<void> {
  const plan = loadPlan();
  const c = plan.cleanup;
  const apply = process.argv.includes('--apply');
  console.log(`${apply ? 'CLEANUP' : 'DRY RUN'}: hapus ${c.sessionIds.length} sesi lama (+presensi), ${c.leaveRequestIds.length} izin lama, ${c.fineIds.length} denda lama, ${c.scheduleIds.length} schedules, ${c.labMemberIds.length} labMembers, ${c.oldClassIds.length} kelas lama (+members), ${c.groupLabIds.length} lab kelompok; rapikan ${plan.rooms.length} ruangan.`);
  if (!apply) {
    console.log('Tidak ada yang dihapus. Tambahkan --apply untuk menghapus (tidak bisa dibatalkan).');
    return;
  }

  const db = connect();

  // Jangan hapus apa pun kalau struktur baru belum lengkap.
  for (const s of plan.sessions) {
    if (!(await db.collection('sessions').doc(s.newId).get()).exists) {
      throw new Error(`sessions/${s.newId} belum ada. Jalankan tahap apply terlebih dahulu.`);
    }
  }

  const newClassIds = new Set(plan.classes.map((x) => x.id));
  for (const id of c.sessionIds) await db.recursiveDelete(db.collection('sessions').doc(id));
  for (const id of c.oldClassIds) if (!newClassIds.has(id)) await db.recursiveDelete(db.collection('classes').doc(id));

  const writer = db.bulkWriter();
  for (const id of c.leaveRequestIds) writer.delete(db.collection('leaveRequests').doc(id));
  for (const id of c.fineIds) writer.delete(db.collection('fines').doc(id));
  for (const id of c.scheduleIds) writer.delete(db.collection('schedules').doc(id));
  for (const id of c.labMemberIds) writer.delete(db.collection('labMembers').doc(id));
  const roomIds = new Set(plan.rooms.map((r) => r.id));
  for (const id of c.groupLabIds) if (!roomIds.has(id)) writer.delete(db.collection('laboratories').doc(id));
  // Ruangan hanya menyimpan data lokasi; alias & kebijakan Sprint 3/4 dibuang.
  const strip = { name: FieldValue.delete(), latitude: FieldValue.delete(), longitude: FieldValue.delete(), mataKuliahId: FieldValue.delete(), gracePeriodMenit: FieldValue.delete(), nominalDenda: FieldValue.delete() };
  for (const room of plan.rooms) writer.set(db.collection('laboratories').doc(room.id), strip, { merge: true });
  await writer.close();
  console.log('Selesai. Data lama sudah dihapus.');
}

// ==========================================

const command = process.argv[2];
const run = command === 'plan' ? runPlan : command === 'apply' ? runApply : command === 'cleanup' ? runCleanup : null;
if (!run) {
  console.error('Perintah: plan | apply | cleanup. Lihat komentar di awal file untuk contoh.');
  process.exit(1);
}
run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
