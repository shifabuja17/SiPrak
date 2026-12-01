/**
 * Penyusun rencana migrasi struktur data SiPrak (fungsi murni, tanpa Firestore).
 *
 * Struktur lama  : laboratories (= kelompok praktikum + titik lokasi Sprint 3), labMembers,
 *                  classes (+members) Sprint 2–3, schedules, sessions (ID acak).
 * Struktur baru  : mataKuliah, laboratories (= ruangan fisik), classes (gabungan kelas +
 *                  jadwal), classMembers, sessions/{classId}_P{nn}, leaveRequests & fines
 *                  dengan kunci sesi baru + classId.
 *
 * Hasilnya ditulis ke file JSON untuk diperiksa manusia sebelum diterapkan. Hal yang tidak
 * bisa ditebak otomatis dicatat di `issues` dan bisa diperbaiki langsung di file rencana.
 */
import type { MataKuliahSeed } from '../data/mata-kuliah-2024';

// ==========================================
// TIPE DATA
// ==========================================

export type Data = Record<string, unknown>;
export interface RawDoc {
  id: string;
  data: Data;
}

export interface Snapshot {
  laboratories: RawDoc[];
  labMembers: RawDoc[];
  /** Koleksi `classes` lama (Sprint 2–3) beserta subkoleksi members. */
  classes: (RawDoc & { members: RawDoc[] })[];
  schedules: RawDoc[];
  sessions: RawDoc[];
  leaveRequests: RawDoc[];
  fines: RawDoc[];
  payments: RawDoc[];
  users: RawDoc[];
  pushTokens: RawDoc[];
}

export interface Jadwal {
  /** 1 = Senin ... 7 = Minggu. */
  hari: number;
  jamMulai: string;
  jamSelesai: string;
}

export interface MataKuliahPlan {
  kode: string;
  gracePeriodMenit: number | null;
  nominalDenda: number | null;
}

export interface RoomPlan {
  id: string;
  nama: string;
  lokasi: string;
  lat: number;
  lng: number;
  radius: number;
  sourceLabIds: string[];
}

export interface ClassPlan {
  id: string;
  periode: string;
  mataKuliahId: string | null;
  kelas: string | null;
  kode: string | null;
  labId: string | null;
  jadwal: Jadwal | null;
  sourceLabIds: string[];
  sourceOldClassIds: string[];
}

export interface MemberPlan {
  id: string;
  classId: string;
  userId: string;
  peran: 'praktikan' | 'asprak';
  aktif: boolean;
  transferredFrom: string | null;
  transferredTo: string | null;
  source: string;
}

export interface SessionPlan {
  oldId: string;
  newId: string;
  classId: string;
  labId: string | null;
  pertemuanKe: number;
  materi: string;
  gracePeriodMenit: number | null;
  nominalDenda: number | null;
}

export interface RekeyPlan {
  oldId: string;
  newId: string;
  sessionId: string;
  classId: string;
  labId: string | null;
}

export interface PaymentPlan {
  id: string;
  oldFineId: string;
  newFineId: string;
}

/** Perubahan role ke bentuk baku: praktikan | asprak | aslab. */
export interface RolePlan {
  collection: 'users' | 'pushTokens';
  id: string;
  from: string;
  to: 'praktikan' | 'asprak' | 'aslab';
}

export interface Issue {
  level: 'error' | 'warning';
  where: string;
  message: string;
}

export interface MigrationPlan {
  version: 1;
  periode: string;
  generatedAt: string;
  mataKuliah: MataKuliahPlan[];
  rooms: RoomPlan[];
  classes: ClassPlan[];
  classMembers: MemberPlan[];
  sessions: SessionPlan[];
  leaveRequests: RekeyPlan[];
  fines: RekeyPlan[];
  payments: PaymentPlan[];
  /** Role lama (mis. `asisten`, huruf besar) yang diganti ke bentuk baku. */
  roles: RolePlan[];
  /** Dokumen lama yang dihapus saat tahap cleanup. */
  cleanup: {
    groupLabIds: string[];
    oldClassIds: string[];
    scheduleIds: string[];
    labMemberIds: string[];
    sessionIds: string[];
    leaveRequestIds: string[];
    fineIds: string[];
  };
  issues: Issue[];
}

// ==========================================
// UTILITAS
// ==========================================

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
/** Jarak maksimum (meter) agar dua titik dianggap ruangan yang sama. */
const SAME_ROOM_METERS = 25;
const HARI = ['minggu', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'];

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function toMillis(value: unknown): number | null {
  if (!value) return null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'object' && value !== null && 'toMillis' in value && typeof value.toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (typeof value === 'number') return value;
  return null;
}

export function slug(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeName(text: string): string {
  return text
    .toLowerCase()
    .replace(/^praktikum\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function clockWIB(ms: number): string {
  const d = new Date(ms + WIB_OFFSET_MS);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

function hariWIB(ms: number): number {
  const day = new Date(ms + WIB_OFFSET_MS).getUTCDay();
  return day === 0 ? 7 : day;
}

/** "Senin, 13:00 - 15:00 WIB" / "senin 13.00-15.00" -> Jadwal. */
export function parseScheduleText(text: string): Jadwal | null {
  const lower = text.toLowerCase();
  const dayIndex = HARI.findIndex((name) => lower.includes(name));
  const times = [...lower.matchAll(/(\d{1,2})[.:](\d{2})/g)].map((m) => `${m[1].padStart(2, '0')}:${m[2]}`);
  if (dayIndex < 0 || times.length < 2) return null;
  return { hari: dayIndex === 0 ? 7 : dayIndex, jamMulai: times[0], jamSelesai: times[1] };
}

/** Huruf + angka kelas paralel, mis. "E2", "D1", dari "SO-E2" / "Sistem Operasi E2" / "Lab B2 D1". */
export function parseKelas(...texts: string[]): string | null {
  for (const text of texts) {
    const tokens = text.split(/[\s\-_/]+/).filter(Boolean);
    for (let i = tokens.length - 1; i >= 0; i -= 1) {
      if (/^[A-Za-z]\d{1,2}$/.test(tokens[i])) return tokens[i].toUpperCase();
    }
  }
  return null;
}

/**
 * "Pertemuan 5: Thread di Linux" / "Modul 5: Thread di Linux"
 *   -> { pertemuanKe: 5, materi: "Thread di Linux" }.
 */
export function parseModule(text: string): { pertemuanKe: number | null; materi: string } {
  const match = text.match(/(?:pertemuan|modul)\s*(?:ke[-\s]*)?(\d{1,2})\s*[:\-–]?\s*(.*)$/i);
  if (match) return { pertemuanKe: Number(match[1]), materi: match[2].trim() };
  return { pertemuanKe: null, materi: text.trim() };
}

function mostCommon<T>(values: T[]): T | null {
  const counts = new Map<string, { value: T; count: number }>();
  for (const value of values) {
    const key = JSON.stringify(value);
    const entry = counts.get(key);
    if (entry) entry.count += 1;
    else counts.set(key, { value, count: 1 });
  }
  let best: { value: T; count: number } | null = null;
  for (const entry of counts.values()) if (!best || entry.count > best.count) best = entry;
  return best ? best.value : null;
}

/**
 * Role baku SiPrak. `asisten` lama dipisah: Asisten Praktikum = `asprak`,
 * Asisten Laboratorium = `aslab`. Huruf besar diseragamkan jadi huruf kecil.
 */
export function canonicalRole(value: unknown): 'praktikan' | 'asprak' | 'aslab' | null {
  switch (str(value).toLowerCase()) {
    case 'praktikan':
      return 'praktikan';
    case 'asprak':
    case 'asisten':
      return 'asprak';
    case 'aslab':
      return 'aslab';
    default:
      return null;
  }
}

export function periodeSlug(periode: string): string {
  return slug(periode);
}

// ==========================================
// PENYUSUN RENCANA
// ==========================================

export function buildPlan(snapshot: Snapshot, mataKuliah: MataKuliahSeed[], periode: string, now = new Date()): MigrationPlan {
  const issues: Issue[] = [];
  const pSlug = periodeSlug(periode);

  // ---------- Mata kuliah: cocokkan teks bebas ke kode resmi ----------
  const mkByName = mataKuliah.map((mk) => ({ mk, name: normalizeName(mk.nama) }));
  function resolveMataKuliah(...texts: string[]): MataKuliahSeed | null {
    for (const text of texts) {
      const raw = text.trim();
      if (!raw) continue;
      const upper = raw.toUpperCase();
      const byCode = mataKuliah.find((mk) => mk.kode === upper || mk.singkatan === upper);
      if (byCode) return byCode;
      const byPrefix = mataKuliah.find((mk) => upper.startsWith(`${mk.singkatan}-`));
      if (byPrefix) return byPrefix;
      const norm = normalizeName(raw);
      const exact = mkByName.find((entry) => entry.name === norm);
      if (exact) return exact.mk;
      // Nama mata kuliah terpanjang yang terkandung di teks (mis. "Sistem Operasi E2").
      const contained = mkByName.filter((entry) => norm.includes(entry.name)).sort((a, b) => b.name.length - a.name.length);
      if (contained.length > 0) return contained[0].mk;
    }
    return null;
  }

  // ---------- Pisahkan lab lama: titik lokasi vs kelompok praktikum ----------
  const groupLabs = snapshot.laboratories.filter((lab) => str(lab.data.mataKuliahId) !== '');
  const pointLabs = snapshot.laboratories.filter((lab) => str(lab.data.mataKuliahId) === '');
  const labById = new Map(snapshot.laboratories.map((lab) => [lab.id, lab]));

  const rooms: RoomPlan[] = [];
  function labCoords(lab: RawDoc) {
    const lat = num(lab.data.lat) ?? num(lab.data.latitude);
    const lng = num(lab.data.lng) ?? num(lab.data.longitude);
    return lat !== null && lng !== null ? { lat, lng } : null;
  }
  function addRoom(id: string, lab: RawDoc, coords: { lat: number; lng: number }, nama: string): RoomPlan {
    const room: RoomPlan = {
      id,
      nama,
      lokasi: str(lab.data.lokasi) || nama,
      lat: coords.lat,
      lng: coords.lng,
      radius: num(lab.data.radius) ?? 50,
      sourceLabIds: [lab.id],
    };
    rooms.push(room);
    return room;
  }
  // Titik lokasi lama langsung menjadi ruangan (ID tetap).
  for (const lab of pointLabs) {
    const coords = labCoords(lab);
    if (!coords) {
      issues.push({ level: 'warning', where: `laboratories/${lab.id}`, message: 'Titik lokasi tanpa koordinat, dilewati.' });
      continue;
    }
    addRoom(lab.id, lab, coords, str(lab.data.nama) || str(lab.data.name) || lab.id);
  }
  /** Ruangan untuk lab kelompok: titik yang sudah ada dalam 25 m, atau ruangan baru. */
  function roomForGroupLab(lab: RawDoc): RoomPlan | null {
    const coords = labCoords(lab);
    if (!coords) {
      issues.push({ level: 'error', where: `laboratories/${lab.id}`, message: 'Lab tanpa koordinat; isi labId kelas secara manual.' });
      return null;
    }
    const near = rooms.find((room) => distanceMeters(room, coords) <= SAME_ROOM_METERS);
    if (near) {
      if (!near.sourceLabIds.includes(lab.id)) near.sourceLabIds.push(lab.id);
      const radius = num(lab.data.radius);
      if (radius !== null && radius !== near.radius) {
        issues.push({
          level: 'warning',
          where: `laboratories/${lab.id}`,
          message: `Radius ${radius} m berbeda dengan ruangan "${near.id}" (${near.radius} m); dipakai ${near.radius} m.`,
        });
      }
      return near;
    }
    const lokasi = str(lab.data.lokasi) || str(lab.data.nama) || str(lab.data.name) || lab.id;
    let id = `ruang-${slug(lokasi)}`;
    while (rooms.some((room) => room.id === id)) id = `${id}-2`;
    return addRoom(id, lab, coords, lokasi);
  }

  // ---------- Kelas baru dari lab kelompok ----------
  const classes: ClassPlan[] = [];
  const classByGroupLab = new Map<string, ClassPlan>();
  const classByOldClass = new Map<string, ClassPlan>();

  function classId(kode: string | null, fallback: string): string {
    return `${pSlug}_${kode ? slug(kode) : slug(fallback)}`;
  }

  for (const lab of groupLabs) {
    const nama = str(lab.data.nama) || str(lab.data.name);
    const mk = resolveMataKuliah(str(lab.data.mataKuliahId), nama);
    const kelas = parseKelas(nama, str(lab.data.mataKuliahId));
    const kode = mk && kelas ? `${mk.singkatan}-${kelas}` : null;
    if (!mk) issues.push({ level: 'error', where: `laboratories/${lab.id}`, message: `Mata kuliah "${str(lab.data.mataKuliahId)}" tidak cocok dengan daftar mataKuliah.` });
    if (!kelas) issues.push({ level: 'error', where: `laboratories/${lab.id}`, message: `Kelas (mis. E2/D1) tidak terbaca dari nama "${nama}".` });
    const room = roomForGroupLab(lab);
    const plan: ClassPlan = {
      id: classId(kode, `lab-${lab.id}`),
      periode,
      mataKuliahId: mk?.kode ?? null,
      kelas,
      kode,
      labId: room?.id ?? null,
      jadwal: null,
      sourceLabIds: [lab.id],
      sourceOldClassIds: [],
    };
    classes.push(plan);
    classByGroupLab.set(lab.id, plan);
  }

  // ---------- Kelas lama Sprint 2–3: gabung ke kelas baru atau jadi kelas sendiri ----------
  const sessionsByOldClass = new Map<string, RawDoc[]>();
  for (const session of snapshot.sessions) {
    const cid = str(session.data.classId);
    if (cid) sessionsByOldClass.set(cid, [...(sessionsByOldClass.get(cid) ?? []), session]);
  }
  for (const old of snapshot.classes) {
    const nama = str(old.data.nama) || str(old.data.className) || str(old.data.practicumName);
    const oldKode = str(old.data.kode) || str(old.data.code);
    const mk = resolveMataKuliah(oldKode, str(old.data.practicumName), nama);
    const kelas = parseKelas(oldKode, nama);
    const kode = mk && kelas ? `${mk.singkatan}-${kelas}` : null;

    // 1) kode sama, 2) sesi kelas lama memakai lab kelompok tertentu.
    let target = kode ? classes.find((c) => c.kode === kode) : undefined;
    if (!target) {
      const labIds = (sessionsByOldClass.get(old.id) ?? []).map((s) => str(s.data.labId));
      const viaLab = labIds.map((id) => classByGroupLab.get(id)).find(Boolean);
      if (viaLab) target = viaLab;
    }
    if (target) {
      target.sourceOldClassIds.push(old.id);
      classByOldClass.set(old.id, target);
      continue;
    }

    if (!mk) issues.push({ level: 'error', where: `classes/${old.id}`, message: `Mata kuliah tidak terbaca dari "${oldKode || nama}".` });
    if (!kelas) issues.push({ level: 'error', where: `classes/${old.id}`, message: `Kelas (mis. E2/D1) tidak terbaca dari "${oldKode || nama}".` });
    // Ruangan dari jadwal/sesi kelas lama yang menunjuk titik lokasi.
    const roomIds = [
      ...snapshot.schedules.filter((s) => str(s.data.classId) === old.id).map((s) => str(s.data.labId)),
      ...(sessionsByOldClass.get(old.id) ?? []).map((s) => str(s.data.labId)),
    ].filter((id) => rooms.some((room) => room.id === id));
    const plan: ClassPlan = {
      id: classId(kode, `kelas-${old.id}`),
      periode,
      mataKuliahId: mk?.kode ?? null,
      kelas,
      kode,
      labId: mostCommon(roomIds),
      jadwal: null,
      sourceLabIds: [],
      sourceOldClassIds: [old.id],
    };
    if (!plan.labId) issues.push({ level: 'error', where: `classes/${old.id}`, message: 'Ruangan kelas tidak bisa ditentukan; isi labId secara manual.' });
    classes.push(plan);
    classByOldClass.set(old.id, plan);
  }

  // ID & kode kelas harus unik dalam satu periode.
  const seenIds = new Map<string, ClassPlan>();
  for (const plan of classes) {
    const dup = seenIds.get(plan.id);
    if (dup) {
      issues.push({ level: 'error', where: `classes(plan)/${plan.id}`, message: `Kode kelas ganda "${plan.kode}" (sumber ${dup.sourceLabIds.concat(dup.sourceOldClassIds).join(', ')} dan ${plan.sourceLabIds.concat(plan.sourceOldClassIds).join(', ')}).` });
      let n = 2;
      while (seenIds.has(`${plan.id}-${n}`)) n += 1;
      plan.id = `${plan.id}-${n}`;
    }
    seenIds.set(plan.id, plan);
  }

  // ---------- Pemetaan sesi lama -> kelas baru ----------
  function classForSession(session: RawDoc): ClassPlan | null {
    return classByGroupLab.get(str(session.data.labId)) ?? classByOldClass.get(str(session.data.classId)) ?? null;
  }

  // ---------- Jadwal kelas: dari schedules, atau pola jam sesi ----------
  for (const plan of classes) {
    const texts = snapshot.schedules
      .filter((s) => plan.sourceOldClassIds.includes(str(s.data.classId)) || plan.sourceLabIds.includes(str(s.data.labId)))
      .map((s) => parseScheduleText(str(s.data.scheduleTime)))
      .filter((j): j is Jadwal => j !== null);
    let jadwal = mostCommon(texts);
    if (!jadwal) {
      const fromSessions = snapshot.sessions
        .filter((s) => classForSession(s) === plan)
        .map((s) => {
          const start = toMillis(s.data.waktuMulai);
          const end = toMillis(s.data.waktuSelesai);
          return start && end ? { hari: hariWIB(start), jamMulai: clockWIB(start), jamSelesai: clockWIB(end) } : null;
        })
        .filter((j): j is Jadwal => j !== null);
      jadwal = mostCommon(fromSessions);
    }
    if (!jadwal) issues.push({ level: 'warning', where: `classes(plan)/${plan.id}`, message: 'Jadwal tidak ditemukan; isi { hari, jamMulai, jamSelesai } secara manual.' });
    if (texts.length > 0 && new Set(texts.map((t) => JSON.stringify(t))).size > 1) {
      issues.push({ level: 'warning', where: `classes(plan)/${plan.id}`, message: 'Ada lebih dari satu jadwal berbeda; dipakai yang paling sering.' });
    }
    plan.jadwal = jadwal;
  }

  // ---------- Kebijakan denda per mata kuliah (dari lab kelompok) ----------
  const mataKuliahPlans: MataKuliahPlan[] = mataKuliah.map((mk) => {
    const labs = groupLabs.filter((lab) => classByGroupLab.get(lab.id)?.mataKuliahId === mk.kode);
    const policies = labs
      .map((lab) => ({ grace: num(lab.data.gracePeriodMenit), nominal: num(lab.data.nominalDenda) }))
      .filter((p) => p.grace !== null || p.nominal !== null);
    const policy = mostCommon(policies);
    if (policies.length > 1 && new Set(policies.map((p) => JSON.stringify(p))).size > 1) {
      issues.push({ level: 'warning', where: `mataKuliah/${mk.kode}`, message: 'Lab dalam mata kuliah ini punya toleransi/denda berbeda; dipakai yang paling sering.' });
    }
    return { kode: mk.kode, gracePeriodMenit: policy?.grace ?? null, nominalDenda: policy?.nominal ?? null };
  });

  // ---------- Anggota kelas ----------
  const members = new Map<string, MemberPlan>();
  for (const m of snapshot.labMembers) {
    const plan = classByGroupLab.get(str(m.data.labId));
    const userId = str(m.data.userId);
    const peran = str(m.data.peran).toLowerCase();
    if (!plan || !userId || (peran !== 'praktikan' && peran !== 'asprak')) {
      issues.push({ level: 'warning', where: `labMembers/${m.id}`, message: 'Keanggotaan dilewati (lab bukan kelompok praktikum, atau data tidak lengkap).' });
      continue;
    }
    const mapLab = (labId: unknown) => {
      const target = classByGroupLab.get(str(labId));
      return target ? target.id : null;
    };
    const id = `${plan.id}_${userId}`;
    members.set(id, {
      id,
      classId: plan.id,
      userId,
      peran,
      aktif: m.data.aktif !== false,
      transferredFrom: mapLab(m.data.transferredFrom),
      transferredTo: mapLab(m.data.transferredTo),
      source: `labMembers/${m.id}`,
    });
  }
  for (const old of snapshot.classes) {
    const plan = classByOldClass.get(old.id);
    if (!plan) continue;
    // Sprint 2–3: kelas dibuat Asprak, jadi pembuatnya dianggap Asprak pengampu.
    const creator = str(old.data.createdBy);
    if (creator) {
      const id = `${plan.id}_${creator}`;
      if (!members.has(id)) {
        members.set(id, {
          id,
          classId: plan.id,
          userId: creator,
          peran: 'asprak',
          aktif: true,
          transferredFrom: null,
          transferredTo: null,
          source: `classes/${old.id}.createdBy`,
        });
        issues.push({ level: 'warning', where: `classMembers/${id}`, message: 'Asprak pengampu diambil dari pembuat kelas lama (createdBy); pastikan benar.' });
      }
    }
    for (const member of old.members) {
      const userId = str(member.data.uid) || member.id;
      const id = `${plan.id}_${userId}`;
      if (members.has(id)) continue; // labMembers (Aslab) lebih diutamakan
      members.set(id, {
        id,
        classId: plan.id,
        userId,
        peran: 'praktikan',
        aktif: true,
        transferredFrom: null,
        transferredTo: null,
        source: `classes/${old.id}/members/${member.id}`,
      });
    }
  }

  // ---------- Sesi: ID baru {classId}_P{nn}, nomor pertemuan & materi dipisah ----------
  const sessions: SessionPlan[] = [];
  const sessionsByClass = new Map<string, RawDoc[]>();
  for (const session of snapshot.sessions) {
    const plan = classForSession(session);
    if (!plan) {
      issues.push({ level: 'error', where: `sessions/${session.id}`, message: 'Kelas sesi tidak bisa ditentukan; sesi tidak dimigrasi.' });
      continue;
    }
    sessionsByClass.set(plan.id, [...(sessionsByClass.get(plan.id) ?? []), session]);
  }
  for (const plan of classes) {
    const list = [...(sessionsByClass.get(plan.id) ?? [])].sort(
      (a, b) => (toMillis(a.data.waktuMulai) ?? 0) - (toMillis(b.data.waktuMulai) ?? 0),
    );
    const used = new Set<number>();
    const parsed = list.map((session) => {
      const text = str(session.data.moduleTitle) || str(session.data.topic) || str(session.data.title);
      return { session, ...parseModule(text) };
    });
    // Nomor yang tertulis dipakai lebih dulu; duplikat/tanpa nomor diberi nomor bebas berikutnya.
    const numbered = parsed.map((item) => {
      if (item.pertemuanKe !== null && !used.has(item.pertemuanKe)) {
        used.add(item.pertemuanKe);
        return { ...item, pertemuanKe: item.pertemuanKe as number };
      }
      return { ...item, pertemuanKe: null as number | null };
    });
    let next = 1;
    for (const item of numbered) {
      if (item.pertemuanKe === null) {
        while (used.has(next)) next += 1;
        item.pertemuanKe = next;
        used.add(next);
        issues.push({ level: 'warning', where: `sessions/${item.session.id}`, message: `Nomor pertemuan tidak tertulis/ganda; diberi nomor ${next}.` });
      }
      const lab = labById.get(str(item.session.data.labId));
      const mkPolicy = mataKuliahPlans.find((m) => m.kode === plan.mataKuliahId);
      sessions.push({
        oldId: item.session.id,
        newId: `${plan.id}_P${String(item.pertemuanKe).padStart(2, '0')}`,
        classId: plan.id,
        labId: plan.labId,
        pertemuanKe: item.pertemuanKe as number,
        materi: item.materi,
        // Kebijakan yang berlaku saat sesi itu: dari lab lama bila ada, kalau tidak dari mata kuliah.
        gracePeriodMenit: (lab ? num(lab.data.gracePeriodMenit) : null) ?? mkPolicy?.gracePeriodMenit ?? null,
        nominalDenda: (lab ? num(lab.data.nominalDenda) : null) ?? mkPolicy?.nominalDenda ?? null,
      });
    }
  }
  const sessionByOld = new Map(sessions.map((s) => [s.oldId, s]));

  // ---------- Izin & denda: kunci baru {sessionId}_{uid} + classId ----------
  function rekey(doc: RawDoc, kind: 'leaveRequests' | 'fines'): RekeyPlan | null {
    const session = sessionByOld.get(str(doc.data.sessionId));
    const uid = kind === 'fines' ? str(doc.data.userId) : str(doc.data.uid);
    if (!session || !uid) {
      issues.push({ level: 'error', where: `${kind}/${doc.id}`, message: 'Sesi tidak termigrasi; dokumen tidak dipindahkan.' });
      return null;
    }
    return { oldId: doc.id, newId: `${session.newId}_${uid}`, sessionId: session.newId, classId: session.classId, labId: session.labId };
  }
  const leaveRequests = snapshot.leaveRequests.map((d) => rekey(d, 'leaveRequests')).filter((p): p is RekeyPlan => p !== null);
  const fines = snapshot.fines.map((d) => rekey(d, 'fines')).filter((p): p is RekeyPlan => p !== null);
  const fineByOld = new Map(fines.map((f) => [f.oldId, f]));

  const payments: PaymentPlan[] = [];
  for (const payment of snapshot.payments) {
    const fine = fineByOld.get(str(payment.data.fineId));
    if (fine && fine.oldId !== fine.newId) payments.push({ id: payment.id, oldFineId: fine.oldId, newFineId: fine.newId });
  }

  // ---------- Role: asisten -> asprak, huruf besar -> huruf kecil ----------
  const roles: RolePlan[] = [];
  for (const kind of ['users', 'pushTokens'] as const) {
    for (const doc of snapshot[kind]) {
      const from = str(doc.data.role);
      const to = canonicalRole(from);
      if (!to) {
        issues.push({ level: 'warning', where: `${kind}/${doc.id}`, message: `Role "${from}" tidak dikenal; tidak diubah.` });
        continue;
      }
      if (from !== to) roles.push({ collection: kind, id: doc.id, from, to });
    }
  }

  return {
    version: 1,
    periode,
    generatedAt: now.toISOString(),
    mataKuliah: mataKuliahPlans,
    rooms,
    classes,
    classMembers: [...members.values()],
    sessions,
    leaveRequests,
    fines,
    payments,
    roles,
    cleanup: {
      groupLabIds: groupLabs.map((lab) => lab.id),
      oldClassIds: snapshot.classes.map((c) => c.id),
      scheduleIds: snapshot.schedules.map((s) => s.id),
      labMemberIds: snapshot.labMembers.map((m) => m.id),
      sessionIds: sessions.filter((s) => s.oldId !== s.newId).map((s) => s.oldId),
      leaveRequestIds: leaveRequests.filter((p) => p.oldId !== p.newId).map((p) => p.oldId),
      fineIds: fines.filter((p) => p.oldId !== p.newId).map((p) => p.oldId),
    },
    issues,
  };
}
