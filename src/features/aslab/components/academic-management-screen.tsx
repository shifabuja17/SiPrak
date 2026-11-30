import { router, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import ConfirmModal from '@/components/common/ConfirmModal';
import SegmentedTabs from '@/components/common/SegmentedTabs';
import { EMPTY_CARD, EMPTY_TEXT, EMPTY_TITLE } from '@/components/common/empty-card';
import { FONT } from '@/constants/fonts';
import { useAcademicCatalog } from '@/features/academic/hooks/use-academic-catalog';
import { classDisplayName, currentPeriode, jadwalLabel } from '@/features/academic/mappers';
import {
  createRoom,
  deleteRoom,
  updateMataKuliahPolicy,
  updateRoom,
  type LatePolicyInput,
  type RoomInput,
} from '@/features/academic/services/catalog-service';
import { subscribeAllActiveClassMembers } from '@/features/academic/services/class-member-service';
import {
  createClass,
  deleteClass,
  updateClassSchedule,
  type ClassInput,
} from '@/features/academic/services/class-service';
import type { ClassMember, MataKuliah, PracticumClass, Room } from '@/features/academic/types';
import { Chip, MetaLine, ScreenTitle, SoftCard, TAB_BAR_SPACE, UI } from '@/features/praktikan/ui/praktikan-ui';

import { formatRupiah, formatShortCoordinate } from '../utils/laboratory-form';
import { ClassFormModal, LatePolicyFormModal, RoomFormModal } from './academic-forms';

type Tab = 'kelas' | 'ruangan' | 'matkul';
const TABS: { key: Tab; label: string }[] = [
  { key: 'kelas', label: 'Kelas' },
  { key: 'ruangan', label: 'Ruangan' },
  { key: 'matkul', label: 'Mata Kuliah' },
];

type DeleteTarget = { kind: 'kelas'; item: PracticumClass } | { kind: 'ruangan'; item: Room };

function message(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Manajemen akademik Aslab: kelas praktikum (mata kuliah + kelas + ruangan + jadwal),
 * ruangan beserta titik presensi, dan kebijakan toleransi/denda per mata kuliah.
 */
export default function AcademicManagementScreen() {
  const [retryKey, setRetryKey] = useState(0);
  const catalog = useAcademicCatalog(true, retryKey);
  const [members, setMembers] = useState<ClassMember[]>([]);
  const [tab, setTab] = useState<Tab>('kelas');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [pageError, setPageError] = useState('');

  const [roomForm, setRoomForm] = useState<{ room: Room | null } | null>(null);
  const [classForm, setClassForm] = useState<{ kelas: PracticumClass | null } | null>(null);
  const [policyTarget, setPolicyTarget] = useState<MataKuliah | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  useEffect(() => subscribeAllActiveClassMembers(setMembers, (error) => setPageError(error.message)), [retryKey]);

  const memberCount = useMemo(() => {
    const counts = new Map<string, { praktikan: number; asprak: number }>();
    for (const member of members) {
      const entry = counts.get(member.classId) ?? { praktikan: 0, asprak: 0 };
      entry[member.peran] += 1;
      counts.set(member.classId, entry);
    }
    return counts;
  }, [members]);

  const classCountByRoom = useMemo(() => {
    const counts = new Map<string, number>();
    catalog.classes.forEach((item) => counts.set(item.labId, (counts.get(item.labId) ?? 0) + 1));
    return counts;
  }, [catalog.classes]);

  const classCountByMk = useMemo(() => {
    const counts = new Map<string, number>();
    catalog.classes.forEach((item) => counts.set(item.mataKuliahId, (counts.get(item.mataKuliahId) ?? 0) + 1));
    return counts;
  }, [catalog.classes]);

  const defaultPeriode = catalog.classes.at(-1)?.periode ?? currentPeriode();
  const query = search.trim().toLowerCase();

  const filteredClasses = useMemo(
    () =>
      catalog.classes.filter((item) => {
        if (!query) return true;
        const mk = catalog.mataKuliahById.get(item.mataKuliahId);
        const room = catalog.roomById.get(item.labId);
        return [item.kode, mk?.nama, room?.nama, item.periode].some((text) => text?.toLowerCase().includes(query));
      }),
    [catalog, query],
  );
  const filteredRooms = catalog.rooms.filter(
    (room) => !query || room.nama.toLowerCase().includes(query) || room.lokasi.toLowerCase().includes(query),
  );
  // Mata kuliah yang sudah punya kelas tampil lebih dulu.
  const filteredMk = catalog.mataKuliah
    .filter((mk) => !query || [mk.nama, mk.kode, mk.singkatan].some((text) => text.toLowerCase().includes(query)))
    .sort((a, b) => Number(classCountByMk.has(b.kode)) - Number(classCountByMk.has(a.kode)));

  async function run(action: () => Promise<unknown>, success: string, close: () => void) {
    try {
      setSaving(true);
      setFormError('');
      await action();
      close();
      setNotice(success);
    } catch (error) {
      setFormError(message(error, 'Gagal menyimpan.'));
    } finally {
      setSaving(false);
    }
  }

  function saveRoom(input: RoomInput) {
    const room = roomForm?.room;
    void run(
      () => (room ? updateRoom(room.id, input) : createRoom(input)),
      `Ruangan "${input.nama.trim()}" disimpan.`,
      () => setRoomForm(null),
    );
  }

  function saveClass(input: ClassInput) {
    const kelas = classForm?.kelas;
    void run(
      () => (kelas ? updateClassSchedule(kelas.id, input.labId, input.jadwal) : createClass(input)),
      kelas ? `Kelas ${kelas.kode} diperbarui.` : `Kelas ${input.singkatan}-${input.kelas.trim().toUpperCase()} dibuat.`,
      () => setClassForm(null),
    );
  }

  function savePolicy(input: LatePolicyInput) {
    const mk = policyTarget;
    if (!mk) return;
    void run(
      () => updateMataKuliahPolicy(mk.kode, input),
      `Kebijakan ${mk.nama}: toleransi ${input.gracePeriodMenit} menit, denda ${formatRupiah(input.nominalDenda)}.`,
      () => setPolicyTarget(null),
    );
  }

  async function confirmDelete() {
    const target = deleteTarget;
    if (!target) return;
    try {
      setSaving(true);
      if (target.kind === 'kelas') await deleteClass(target.item.id);
      else await deleteRoom(target.item.id);
      setNotice(`${target.kind === 'kelas' ? 'Kelas' : 'Ruangan'} "${target.kind === 'kelas' ? target.item.kode : target.item.nama}" dihapus.`);
    } catch (error) {
      setPageError(message(error, 'Gagal menghapus.'));
    } finally {
      setSaving(false);
      setDeleteTarget(null);
    }
  }

  const openForm = (open: () => void) => {
    setFormError('');
    setNotice('');
    open();
  };

  const error = catalog.error || pageError;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ScreenTitle title="Manajemen Kelas" subtitle="Kelola kelas praktikum, ruangan presensi, dan denda per mata kuliah." />

        <SegmentedTabs options={TABS} value={tab} onChange={setTab} />

        <View style={styles.actionRow}>
          {tab === 'kelas' ? (
            <>
              <ActionButton primary label="+ Tambah Kelas" onPress={() => openForm(() => setClassForm({ kelas: null }))} />
              <ActionButton label="Bulk Insert Kelas" onPress={() => router.push('/aslab/bulk-classes' as Href)} />
            </>
          ) : tab === 'ruangan' ? (
            <ActionButton primary label="+ Tambah Ruangan" onPress={() => openForm(() => setRoomForm({ room: null }))} />
          ) : null}
        </View>

        <View style={styles.searchBox}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={tab === 'kelas' ? 'Cari kode kelas, mata kuliah, ruangan...' : tab === 'ruangan' ? 'Cari ruangan...' : 'Cari mata kuliah...'}
            placeholderTextColor={UI.border}
            style={styles.searchInput}
            autoCorrect={false}
          />
          {search ? (
            <Pressable hitSlop={8} onPress={() => setSearch('')}>
              <Text style={styles.clearText}>Hapus</Text>
            </Pressable>
          ) : null}
        </View>

        {notice ? (
          <View style={styles.successBox}>
            <Text style={styles.successText}>{notice}</Text>
            <Pressable hitSlop={8} onPress={() => setNotice('')}>
              <Text style={styles.dismissText}>Tutup</Text>
            </Pressable>
          </View>
        ) : null}

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              onPress={() => {
                setPageError('');
                setRetryKey((key) => key + 1);
              }}
              style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
            >
              <Text style={styles.retryText}>Coba Lagi</Text>
            </Pressable>
          </View>
        ) : null}

        {catalog.loading ? (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color={UI.ink} />
            <Text style={styles.muted}>Memuat data...</Text>
          </View>
        ) : tab === 'kelas' ? (
          filteredClasses.length === 0 ? (
            <Empty
              title={query ? 'Kelas Tidak Ditemukan' : 'Belum Ada Kelas'}
              text={query ? 'Tidak ada kelas yang cocok.' : catalog.rooms.length ? 'Tekan "+ Tambah Kelas" untuk membuat kelas.' : 'Tambahkan ruangan dulu di tab Ruangan.'}
            />
          ) : (
            filteredClasses.map((kelas) => {
              const mk = catalog.mataKuliahById.get(kelas.mataKuliahId);
              const room = catalog.roomById.get(kelas.labId);
              const count = memberCount.get(kelas.id) ?? { praktikan: 0, asprak: 0 };
              const classParam = encodeURIComponent(kelas.id);
              return (
                <SoftCard key={kelas.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={styles.flex}>
                      <Text style={styles.cardTitle}>{kelas.kode}</Text>
                      <Text style={styles.cardSubtitle} numberOfLines={2}>
                        {classDisplayName(mk, kelas)}
                      </Text>
                    </View>
                    <Chip label={kelas.periode} tone="soft" />
                  </View>
                  <MetaLine icon="place" color={UI.muted} textStyle={styles.meta}>
                    {room?.nama ?? 'Ruangan tidak ditemukan'}
                  </MetaLine>
                  <MetaLine icon="time" color={UI.muted} textStyle={styles.meta}>
                    {jadwalLabel(kelas.jadwal)}
                  </MetaLine>
                  <View style={styles.metrics}>
                    <Metric label="PRAKTIKAN" value={String(count.praktikan)} />
                    <Metric label="ASPRAK" value={count.asprak ? String(count.asprak) : 'Belum ada'} warn={!count.asprak} />
                  </View>
                  <View style={styles.row}>
                    <SmallButton label="Edit" tone="dark" onPress={() => openForm(() => setClassForm({ kelas }))} />
                    <SmallButton label="Hapus" tone="danger" onPress={() => setDeleteTarget({ kind: 'kelas', item: kelas })} />
                  </View>
                  <View style={styles.row}>
                    <SmallButton label="Tambah Praktikan" tone="accent" onPress={() => router.push(`/aslab/praktikan-insert?classId=${classParam}` as Href)} />
                    <SmallButton label="Tambah Asprak" tone="accent" onPress={() => router.push(`/aslab/asprak-insert?classId=${classParam}` as Href)} />
                  </View>
                  <SmallButton label="Lihat Detail Anggota" tone="outline" onPress={() => router.push(`/aslab/class-detail/${classParam}` as Href)} />
                </SoftCard>
              );
            })
          )
        ) : tab === 'ruangan' ? (
          filteredRooms.length === 0 ? (
            <Empty title="Belum Ada Ruangan" text='Tekan "+ Tambah Ruangan" untuk menambahkan titik presensi.' />
          ) : (
            filteredRooms.map((room) => (
              <SoftCard key={room.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={[styles.cardTitle, styles.flex]}>{room.nama}</Text>
                  <Chip label={`${classCountByRoom.get(room.id) ?? 0} kelas`} tone="soft" />
                </View>
                <MetaLine icon="place" color={UI.muted} textStyle={styles.meta}>
                  {room.lokasi || 'Keterangan lokasi belum diisi'}
                </MetaLine>
                <View style={styles.metrics}>
                  <Metric label="KOORDINAT" value={formatShortCoordinate(room.lat, room.lng)} />
                  <Metric label="RADIUS" value={`${room.radius} m`} />
                </View>
                <View style={styles.row}>
                  <SmallButton label="Edit" tone="dark" onPress={() => openForm(() => setRoomForm({ room }))} />
                  <SmallButton label="Hapus" tone="danger" onPress={() => setDeleteTarget({ kind: 'ruangan', item: room })} />
                </View>
              </SoftCard>
            ))
          )
        ) : filteredMk.length === 0 ? (
          <Empty title="Mata Kuliah Tidak Ditemukan" text="Data mata kuliah diisi lewat script seed." />
        ) : (
          filteredMk.map((mk) => {
            const unset = mk.gracePeriodMenit == null || mk.nominalDenda == null;
            const kelasCount = classCountByMk.get(mk.kode) ?? 0;
            return (
              <SoftCard key={mk.kode} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.flex}>
                    <Text style={styles.cardTitle}>{mk.nama}</Text>
                    <Text style={styles.cardSubtitle}>
                      {mk.kode} · {mk.singkatan || '-'} · Semester {mk.semester} · {kelasCount} kelas
                    </Text>
                  </View>
                  {unset && kelasCount > 0 ? <Chip label="Belum diatur" tone="accent" /> : null}
                </View>
                <View style={styles.metrics}>
                  <Metric label="TOLERANSI" value={mk.gracePeriodMenit != null ? `${mk.gracePeriodMenit} menit` : '-'} />
                  <Metric label="DENDA" value={mk.nominalDenda != null ? formatRupiah(mk.nominalDenda) : '-'} />
                </View>
                <SmallButton label="Atur Toleransi & Denda" tone="dark" onPress={() => openForm(() => setPolicyTarget(mk))} />
              </SoftCard>
            );
          })
        )}
      </ScrollView>

      <RoomFormModal
        visible={roomForm !== null}
        room={roomForm?.room ?? null}
        saving={saving}
        submitError={formError}
        onClose={() => setRoomForm(null)}
        onSubmit={saveRoom}
      />
      <ClassFormModal
        visible={classForm !== null}
        kelas={classForm?.kelas ?? null}
        defaultPeriode={defaultPeriode}
        mataKuliah={catalog.mataKuliah}
        rooms={catalog.rooms}
        saving={saving}
        submitError={formError}
        onClose={() => setClassForm(null)}
        onSubmit={saveClass}
      />
      <LatePolicyFormModal
        visible={policyTarget !== null}
        mataKuliah={policyTarget}
        saving={saving}
        submitError={formError}
        onClose={() => setPolicyTarget(null)}
        onSubmit={savePolicy}
      />
      <ConfirmModal
        visible={deleteTarget !== null}
        title={deleteTarget?.kind === 'kelas' ? 'Hapus Kelas?' : 'Hapus Ruangan?'}
        message={
          deleteTarget?.kind === 'kelas'
            ? `Kelas ${deleteTarget.item.kode} akan dihapus permanen. Penghapusan ditolak bila kelas sudah punya sesi atau anggota.`
            : deleteTarget
              ? `Ruangan "${deleteTarget.item.nama}" akan dihapus permanen. Penghapusan ditolak bila masih dipakai kelas.`
              : ''
        }
        confirmText={saving ? 'Menghapus...' : 'Hapus'}
        cancelText="Batal"
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => {
          if (!saving) setDeleteTarget(null);
        }}
      />
    </SafeAreaView>
  );
}

function ActionButton({ label, onPress, primary }: { label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [primary ? styles.primaryBtn : styles.secondaryBtn, pressed && styles.pressed]}
    >
      <Text style={primary ? styles.primaryText : styles.secondaryText}>{label}</Text>
    </Pressable>
  );
}

const SMALL_TONES = {
  dark: { bg: UI.ink, border: UI.ink, text: UI.onColor },
  danger: { bg: UI.page, border: UI.danger, text: UI.danger },
  accent: { bg: UI.accent, border: UI.accent, text: UI.onColor },
  outline: { bg: UI.page, border: UI.ink, text: UI.ink },
} as const;

function SmallButton({ label, tone, onPress }: { label: string; tone: keyof typeof SMALL_TONES; onPress: () => void }) {
  const colors = SMALL_TONES[tone];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.smallBtn, { backgroundColor: colors.bg, borderColor: colors.border }, pressed && styles.pressed]}
    >
      <Text style={[styles.smallText, { color: colors.text }]}>{label}</Text>
    </Pressable>
  );
}

function Metric({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.metricValue, warn && styles.metricWarn]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <SoftCard style={styles.empty}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{text}</Text>
    </SoftCard>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: UI.page, flex: 1 },
  content: { gap: 14, paddingBottom: TAB_BAR_SPACE, paddingHorizontal: UI.padding, paddingTop: 16 },
  flex: { flex: 1 },
  actionRow: { gap: 10 },
  primaryBtn: {
    alignItems: 'center',
    backgroundColor: UI.accent,
    borderRadius: 999,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 18,
  },
  primaryText: { fontFamily: FONT.bold, color: UI.onColor, fontSize: 14 },
  secondaryBtn: {
    alignItems: 'center',
    borderColor: UI.ink,
    borderRadius: 999,
    borderWidth: 1.5,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 18,
  },
  secondaryText: { fontFamily: FONT.bold, color: UI.ink, fontSize: 14 },
  searchBox: {
    alignItems: 'center',
    backgroundColor: UI.soft,
    borderColor: UI.line,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
  },
  searchInput: { fontFamily: FONT.regular, color: UI.ink, flex: 1, fontSize: 14, paddingVertical: 11 },
  clearText: { fontFamily: FONT.bold, color: UI.accent, fontSize: 12 },
  successBox: {
    alignItems: 'center',
    backgroundColor: UI.ink,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  successText: { fontFamily: FONT.semibold, color: UI.onColor, flex: 1, fontSize: 12, lineHeight: 18 },
  dismissText: { fontFamily: FONT.bold, color: UI.accent, fontSize: 12 },
  errorBox: { backgroundColor: UI.danger, borderRadius: 14, gap: 10, padding: 14 },
  errorText: { fontFamily: FONT.regular, color: UI.onColor, fontSize: 12, lineHeight: 18 },
  retryBtn: { alignSelf: 'flex-start', backgroundColor: UI.page, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  retryText: { fontFamily: FONT.bold, color: UI.ink, fontSize: 12 },
  loading: { alignItems: 'center', gap: 10, paddingVertical: 36 },
  muted: { fontFamily: FONT.regular, color: UI.muted, fontSize: 13 },
  card: { gap: 10 },
  cardTop: { alignItems: 'flex-start', flexDirection: 'row', gap: 10 },
  cardTitle: { fontFamily: FONT.extrabold, color: UI.ink, fontSize: 17, lineHeight: 22 },
  cardSubtitle: { fontFamily: FONT.regular, color: UI.muted, fontSize: 13, lineHeight: 18 },
  meta: { fontFamily: FONT.regular, color: UI.muted, fontSize: 13, lineHeight: 18 },
  metrics: { backgroundColor: UI.soft, borderRadius: 14, flexDirection: 'row', gap: 10, padding: 12 },
  metric: { flex: 1, gap: 2 },
  metricLabel: { fontFamily: FONT.bold, color: UI.muted, fontSize: 10, letterSpacing: 0.4 },
  metricValue: { fontFamily: FONT.extrabold, color: UI.ink, fontSize: 13 },
  metricWarn: { color: UI.danger },
  row: { flexDirection: 'row', gap: 10 },
  smallBtn: {
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1.2,
    flex: 1,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  smallText: { fontFamily: FONT.bold, fontSize: 13 },
  empty: { ...EMPTY_CARD },
  emptyTitle: { ...EMPTY_TITLE },
  emptyText: { ...EMPTY_TEXT },
  pressed: { opacity: 0.72 },
});
