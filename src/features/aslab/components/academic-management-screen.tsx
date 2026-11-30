import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTabBarOverlap } from '@/components/app-tabs';
import ConfirmModal from '@/components/common/ConfirmModal';
import SearchField from '@/components/common/search-field';
import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { PillTabsBar } from '@/features/aslab-dashboard/components/dashboard-ui';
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
import {
  ActionSquare,
  ASPRAK_COLORS as C,
  ASPRAK_H_PADDING,
  EmptyNote,
  MetaItem,
  PagedList,
  StatusChip,
} from '@/features/assistant/components/asprak-ui';
import HistoryHeader from '@/features/praktikan/components/history-header';

import { formatRupiah, formatShortCoordinate } from '../utils/laboratory-form';
import { ClassFormModal, LatePolicyFormModal, RoomFormModal } from './academic-forms';

type Tab = 'kelas' | 'ruangan' | 'matkul';
const TABS: { key: Tab; label: string }[] = [
  { key: 'kelas', label: 'Kelas' },
  { key: 'ruangan', label: 'Ruangan' },
  { key: 'matkul', label: 'Mata Kuliah' },
];

type DeleteTarget = { kind: 'kelas'; item: PracticumClass } | { kind: 'ruangan'; item: Room };

/** Jarak tombol halaman ke navbar melayang. */
const NAVBAR_GAP = 40;

function message(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Manajemen Aslab: kelas praktikum (mata kuliah + kelas + ruangan + jadwal), ruangan
 * beserta titik presensi, dan kebijakan toleransi/denda per mata kuliah. Gaya mengikuti
 * halaman Asprak: header RECTANGLES, tab pil, kartu putih berhalaman tanpa gulir.
 * Detail Kelas (edit, anggota, hapus) hanya dibuka lewat tombol info di kartu kelas; kartu ruangan & mata
 * kuliah langsung membuka form ubah.
 */
export default function AcademicManagementScreen() {
  const tabBarOverlap = useTabBarOverlap();
  const [retryKey, setRetryKey] = useState(0);
  const catalog = useAcademicCatalog(true, retryKey);
  const [members, setMembers] = useState<ClassMember[]>([]);
  // `?tab=ruangan&at=...` (mis. dari tombol pengaturan di peta) membuka tab tertentu.
  const params = useLocalSearchParams<{ tab?: string; at?: string }>();
  const routeTab = params.tab === 'ruangan' || params.tab === 'matkul' || params.tab === 'kelas' ? params.tab : null;
  const routeKey = routeTab ? `${routeTab}|${params.at ?? ''}` : '';
  const [tabState, setTabState] = useState<{ key: string; tab: Tab }>({ key: routeKey, tab: routeTab ?? 'kelas' });
  const tab: Tab = tabState.key === routeKey ? tabState.tab : (routeTab ?? tabState.tab);
  const setTab = (next: Tab) => setTabState({ key: routeKey, tab: next });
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

  let list: ReactNode;
  if (catalog.loading) {
    list = <EmptyNote text="Memuat data..." />;
  } else if (tab === 'kelas') {
    list = (
      <PagedList
        items={filteredClasses}
        keyOf={(kelas) => kelas.id}
        estimatedHeight={104}
        min={2}
        resetKey={`kelas|${query}`}
        empty={
          query
            ? 'Tidak ada kelas yang cocok dengan pencarian'
            : catalog.rooms.length
              ? 'Belum ada kelas. Tekan Tambah Kelas untuk membuat kelas.'
              : 'Tambahkan ruangan dulu di tab Ruangan.'
        }
        renderItem={(kelas, onLayout) => {
          const count = memberCount.get(kelas.id) ?? { praktikan: 0, asprak: 0 };
          return (
            <Card
              onLayout={onLayout}
              accessibilityLabel={`Kelas ${kelas.kode}`}
              title={classDisplayName(catalog.mataKuliahById.get(kelas.mataKuliahId), kelas)}
              subtitle={`${kelas.kode} · ${kelas.periode}`}
              meta={
                <>
                  <View style={styles.metaRow}>
                    <MetaItem icon="timeBold" text={jadwalLabel(kelas.jadwal)} />
                    <MetaItem icon="locationBold" text={catalog.roomById.get(kelas.labId)?.nama ?? 'Ruangan tidak ditemukan'} />
                  </View>
                  <View style={styles.metaRow}>
                    <MetaItem icon="participantsBold" text={`${count.praktikan} Praktikan`} />
                    <MetaItem
                      icon="profileBold"
                      text={count.asprak ? `${count.asprak} Asprak` : 'Belum ada Asprak'}
                      color={count.asprak ? C.accent : C.red}
                    />
                  </View>
                </>
              }
              actions={
                <ActionSquare
                  icon="infoBold"
                  label={`Detail kelas ${kelas.kode}`}
                  onPress={() => router.push(`/aslab/class-detail/${encodeURIComponent(kelas.id)}` as Href)}
                />
              }
            />
          );
        }}
      />
    );
  } else if (tab === 'ruangan') {
    list = (
      <PagedList
        items={filteredRooms}
        keyOf={(room) => room.id}
        estimatedHeight={88}
        min={2}
        resetKey={`ruangan|${query}`}
        empty={query ? 'Tidak ada ruangan yang cocok dengan pencarian' : 'Belum ada ruangan. Tekan Tambah Ruangan untuk menambahkan titik presensi.'}
        renderItem={(room, onLayout) => (
          <Card
            onLayout={onLayout}
            accessibilityLabel={`Ruangan ${room.nama}`}
            title={room.nama}
            subtitle={room.lokasi || 'Keterangan lokasi belum diisi'}
            meta={
              <>
                <MetaItem icon="gpsBold" text={formatShortCoordinate(room.lat, room.lng)} />
                <MetaItem icon="locationBold" text={`Radius Presensi: ${room.radius} m`} />
                <MetaItem icon="classBold" text={`${classCountByRoom.get(room.id) ?? 0} Kelas`} />
              </>
            }
            actions={
              <ActionSquare
                icon="editBold"
                label={`Edit ruangan ${room.nama}`}
                onPress={() => openForm(() => setRoomForm({ room }))}
              />
            }
          />
        )}
      />
    );
  } else {
    list = (
      <PagedList
        items={filteredMk}
        keyOf={(mk) => mk.kode}
        estimatedHeight={80}
        min={2}
        resetKey={`matkul|${query}`}
        empty="Mata kuliah tidak ditemukan"
        renderItem={(mk, onLayout) => {
          const unset = mk.gracePeriodMenit == null || mk.nominalDenda == null;
          const kelasCount = classCountByMk.get(mk.kode) ?? 0;
          return (
            <Card
              onLayout={onLayout}
              onPress={() => openForm(() => setPolicyTarget(mk))}
              accessibilityLabel={`${mk.nama}. Ketuk untuk mengatur toleransi dan denda.`}
              title={mk.nama}
              subtitle={`${mk.kode} · ${mk.singkatan || '-'} · Semester ${mk.semester} · ${kelasCount} kelas`}
              chip={unset && kelasCount > 0 ? <StatusChip label="BELUM DIATUR" tone="accent" /> : null}
              meta={
                <View style={styles.metaRow}>
                  <MetaItem
                    icon="timeBold"
                    text={mk.gracePeriodMenit != null ? `Toleransi ${mk.gracePeriodMenit} menit` : 'Toleransi belum diatur'}
                  />
                  <MetaItem
                    icon="lateBold"
                    text={mk.nominalDenda != null ? `Denda ${formatRupiah(mk.nominalDenda)}` : 'Denda belum diatur'}
                  />
                </View>
              }
            />
          );
        }}
      />
    );
  }

  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <HistoryHeader title="Manajemen" art="rectangles" />

      <View style={styles.tabs}>
        <PillTabsBar<Tab>
          options={TABS}
          value={tab}
          onChange={(next) => {
            setTab(next);
            setSearch('');
          }}
        />
      </View>

      <View style={styles.toolbar}>
        <SearchField
          value={search}
          onChangeText={setSearch}
          placeholder={tab === 'kelas' ? 'Cari kelas' : tab === 'ruangan' ? 'Cari ruangan' : 'Cari mata kuliah'}
        />
        {tab === 'kelas' ? (
          <>
            <PillButton label="Tambah Kelas" onPress={() => openForm(() => setClassForm({ kelas: null }))} />
          </>
        ) : tab === 'ruangan' ? (
          <PillButton label="Tambah Ruangan" onPress={() => openForm(() => setRoomForm({ room: null }))} />
        ) : null}
      </View>

      {notice || error ? (
        <View style={styles.banners}>
          {notice ? (
            <Banner text={notice} color={C.green} actionLabel="Tutup" onAction={() => setNotice('')} />
          ) : null}
          {error ? (
            <Banner
              text={error}
              color={C.red}
              actionLabel="Coba Lagi"
              onAction={() => {
                setPageError('');
                setRetryKey((key) => key + 1);
              }}
            />
          ) : null}
        </View>
      ) : null}

      {/* Isi berhenti di atas navbar melayang; halaman tidak digulir. */}
      <View style={[styles.body, { paddingBottom: tabBarOverlap + NAVBAR_GAP }]}>{list}</View>

      <RoomFormModal
        visible={roomForm !== null}
        room={roomForm?.room ?? null}
        saving={saving}
        submitError={formError}
        onClose={() => setRoomForm(null)}
        onSubmit={saveRoom}
        onDelete={() => {
          const room = roomForm?.room;
          if (!room) return;
          setRoomForm(null);
          // Tunggu sheet form tertutup sebelum konfirmasi hapus dibuka.
          setTimeout(() => setDeleteTarget({ kind: 'ruangan', item: room }), 350);
        }}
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
        onBulk={() => {
          setClassForm(null);
          router.push('/aslab/bulk-classes' as Href);
        }}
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
            ? `Kelas ${deleteTarget.item.kode} akan dihapus permanen.`
            : deleteTarget
              ? `Ruangan "${deleteTarget.item.nama}" akan dihapus permanen.`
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
    </View>
  );
}

// ==========================================
// KOMPONEN
// ==========================================

/** Kartu putih: judul, subjudul oranye, chip di kanan atas, baris info, dan tombol kotak. */
function Card({
  title,
  subtitle,
  chip,
  meta,
  actions,
  onPress,
  onLayout,
  accessibilityLabel,
}: {
  title: string;
  subtitle: string;
  chip?: ReactNode;
  meta: ReactNode;
  /** Tombol kotak di kanan kartu. */
  actions?: ReactNode;
  /** Tanpa onPress kartu tidak bisa ditekan (aksi hanya lewat tombol). */
  onPress?: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
  accessibilityLabel: string;
}) {
  return (
    <Pressable
      onLayout={onLayout}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.cardMain}>
        <View style={styles.cardText}>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.cardSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
          <View style={styles.metaList}>{meta}</View>
        </View>
        {chip || actions ? (
          // Tanpa chip, tombol tetap di pojok kanan bawah kartu.
          <View style={[styles.cardSide, !chip && styles.cardSideBottom]}>
            {chip ?? <View />}
            {actions ? <View style={styles.actions}>{actions}</View> : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Tombol pil setinggi tombol filter: oranye penuh, atau bergaris oranye. */
function PillButton({ label, onPress, outline = false }: { label: string; onPress: () => void; outline?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, outline ? styles.pillOutline : styles.pillFilled, pressed && styles.pressed]}
    >
      {outline ? null : <PlusIcon />}
      <Text style={[styles.pillText, outline && styles.pillTextOutline]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function Banner({
  text,
  color,
  actionLabel,
  onAction,
}: {
  text: string;
  color: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <View style={[styles.banner, { borderColor: color }]}>
      <Text style={[styles.bannerText, { color }]}>{text}</Text>
      <Pressable hitSlop={8} onPress={onAction} accessibilityRole="button">
        <Text style={[styles.bannerAction, { color }]}>{actionLabel}</Text>
      </Pressable>
    </View>
  );
}

function PlusIcon() {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
      <Path d="M12 5V19M5 12H19" stroke={C.white} strokeWidth={2.4} strokeLinecap="round" />
    </Svg>
  );
}


const styles = StyleSheet.create({
  page: {
    backgroundColor: PAGE_BG,
    flex: 1,
  },
  pressed: {
    opacity: 0.72,
  },
  tabs: {
    marginTop: 16,
    paddingHorizontal: ASPRAK_H_PADDING,
  },
  toolbar: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    marginTop: 12,
    paddingHorizontal: ASPRAK_H_PADDING,
  },
  pill: {
    alignItems: 'center',
    borderRadius: 17,
    flexDirection: 'row',
    gap: 5,
    height: 34,
    paddingHorizontal: 12,
  },
  pillFilled: {
    backgroundColor: C.accent,
  },
  pillOutline: {
    backgroundColor: CARD_BG,
    borderColor: C.accent,
    borderWidth: 1,
  },
  pillText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 12.5,
    letterSpacing: -0.3,
  },
  pillTextOutline: {
    color: C.accent,
  },
  banners: {
    gap: 6,
    marginTop: 10,
    paddingHorizontal: ASPRAK_H_PADDING,
  },
  banner: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bannerText: {
    flex: 1,
    fontFamily: FONT.medium,
    fontSize: 12,
    lineHeight: 16,
  },
  bannerAction: {
    fontFamily: FONT.bold,
    fontSize: 12,
  },
  body: {
    flex: 1,
    marginTop: 10,
    paddingHorizontal: ASPRAK_H_PADDING,
  },
  card: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 18,
    borderWidth: 1,
    gap: 8,
    paddingBottom: 12,
    paddingLeft: 16,
    paddingRight: 10,
    paddingTop: 12,
  },
  cardMain: {
    flexDirection: 'row',
    gap: 8,
  },
  cardText: {
    flex: 1,
  },
  cardTitle: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 14,
    letterSpacing: -0.3,
    lineHeight: 18,
  },
  cardSubtitle: {
    color: C.accent,
    fontFamily: FONT.semibold,
    fontSize: 12.5,
    letterSpacing: -0.2,
    lineHeight: 16,
    marginTop: 2,
  },
  metaList: {
    gap: 4,
    marginTop: 8,
  },
  metaRow: {
    alignItems: 'center',
    columnGap: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 4,
  },
  cardSide: {
    alignItems: 'flex-end',
    gap: 8,
    justifyContent: 'space-between',
  },
  cardSideBottom: {
    justifyContent: 'flex-end',
  },
  actions: {
    flexDirection: 'row',
    gap: 6,
  },
});
