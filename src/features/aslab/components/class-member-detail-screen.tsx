import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import ConfirmModal from '@/components/common/ConfirmModal';
import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { useAuth } from '@/context/AuthContext';
import { PillTabsBar } from '@/features/aslab-dashboard/components/dashboard-ui';
import { useAcademicCatalog } from '@/features/academic/hooks/use-academic-catalog';
import { classDisplayName, jadwalLabel } from '@/features/academic/mappers';
import {
  deactivateClassMember,
  loadUsersLookupMap,
  subscribeActiveClassMembers,
} from '@/features/academic/services/class-member-service';
import { deleteClass, updateClassSchedule, type ClassInput } from '@/features/academic/services/class-service';
import type { ClassMember, ClassMemberRole } from '@/features/academic/types';
import {
  ActionSquare,
  ASPRAK_COLORS as C,
  ASPRAK_H_PADDING,
  EmptyNote,
  PagedList,
  PersonCard,
} from '@/features/assistant/components/asprak-ui';
import { buildUsersLookupMap, type UsersLookupMap } from '@/features/bulk';
import HistoryHeader from '@/features/praktikan/components/history-header';
import { BookBoldIcon } from '@/features/praktikan/components/praktikan-home-icons';
import { DetailHeading, InfoPill, PillStack } from '@/features/praktikan/components/session-detail-ui';

import { ClassFormModal } from './academic-forms';
import AddMemberModal from './add-member-modal';
import MemberSearchBar, { useMemberSearch } from '@/features/assistant/components/member-search-bar';
import TransferMemberModal from './transfer-member-modal';
import { isAslabRole } from '@/types/user';

const EMPTY_USERS_MAP: UsersLookupMap = buildUsersLookupMap([]);
const BOTTOM_GAP = 24;

const ROLE_LABEL: Record<ClassMemberRole, string> = { praktikan: 'Praktikan', asprak: 'Asprak' };

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/aslab/classes' as Href);
}

/**
 * Detail Kelas (Aslab): info kelas, lalu Praktikan / Asprak aktif per halaman. Dari sini
 * Aslab menambah, memindahkan, dan mengeluarkan anggota, serta menghapus kelas.
 * Gaya mengikuti halaman Asprak (header RECTANGLES, kapsul info, kartu orang).
 */
export default function ClassMemberDetailScreen() {
  const { classId: routeClassId } = useLocalSearchParams<{ classId: string }>();
  const classId = (Array.isArray(routeClassId) ? routeClassId[0] : routeClassId)?.trim() ?? '';
  const insets = useSafeAreaInsets();

  const { profile, loading: authLoading } = useAuth();
  const isAuthorized = isAslabRole(profile?.role);

  const catalog = useAcademicCatalog(isAuthorized);
  const kelas = catalog.classById.get(classId) ?? null;
  const mk = kelas ? catalog.mataKuliahById.get(kelas.mataKuliahId) : undefined;
  const room = kelas ? catalog.roomById.get(kelas.labId) : undefined;

  const [members, setMembers] = useState<ClassMember[] | null>(null);
  const [usersMap, setUsersMap] = useState<UsersLookupMap>(EMPTY_USERS_MAP);
  const [pageError, setPageError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ClassMemberRole>('praktikan');
  const [retryNonce, setRetryNonce] = useState(0);
  const [removeTarget, setRemoveTarget] = useState<ClassMember | null>(null);
  const [transferTarget, setTransferTarget] = useState<ClassMember | null>(null);
  const [notice, setNotice] = useState('');
  const [editVisible, setEditVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  const [editError, setEditError] = useState('');
  const [confirmDeleteClass, setConfirmDeleteClass] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleRetry = useCallback(() => {
    setPageError(null);
    setRetryNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (authLoading || !isAuthorized || !classId) return;
    let active = true;

    const unsubMembers = subscribeActiveClassMembers(
      classId,
      (nextMembers) => {
        if (active) setMembers(nextMembers);
      },
      (err) => {
        if (active) setPageError(err.message);
      },
    );

    loadUsersLookupMap()
      .then((map) => {
        if (active) setUsersMap(map);
      })
      .catch((err: unknown) => {
        if (active) setPageError(err instanceof Error ? err.message : 'Gagal memuat detail profil anggota.');
      });

    return () => {
      active = false;
      unsubMembers();
    };
  }, [authLoading, isAuthorized, classId, retryNonce]);

  const byRole = useMemo(() => {
    const list = (members ?? []).filter((member) => member.aktif);
    const sortByName = (a: ClassMember, b: ClassMember) =>
      (usersMap.byUid.get(a.userId)?.nama ?? a.userId).localeCompare(usersMap.byUid.get(b.userId)?.nama ?? b.userId, 'id');
    return {
      praktikan: list.filter((member) => member.peran === 'praktikan').sort(sortByName),
      asprak: list.filter((member) => member.peran === 'asprak').sort(sortByName),
    };
  }, [members, usersMap]);

  const visibleMembers = byRole[activeTab];
  // Cari nama / NIM dan urutkan nama A-Z atau Z-A pada tab aktif.
  const search = useMemberSearch(
    visibleMembers,
    (member) => usersMap.byUid.get(member.userId)?.nama ?? member.userId,
    (member) => usersMap.byUid.get(member.userId)?.nim,
  );
  const roleLabel = ROLE_LABEL[activeTab];

  async function confirmRemove() {
    const target = removeTarget;
    if (!target) return;
    try {
      setBusy(true);
      await deactivateClassMember(target.classId, target.userId);
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Gagal mengeluarkan anggota.');
    } finally {
      setBusy(false);
      setRemoveTarget(null);
    }
  }

  async function saveClass(input: ClassInput) {
    if (!kelas) return;
    try {
      setBusy(true);
      setEditError('');
      await updateClassSchedule(kelas.id, input.labId, input.jadwal);
      setEditVisible(false);
      setNotice(`Kelas ${kelas.kode} diperbarui.`);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Gagal menyimpan kelas.');
    } finally {
      setBusy(false);
    }
  }

  async function removeClass() {
    if (!kelas) return;
    try {
      setBusy(true);
      await deleteClass(kelas.id);
      setConfirmDeleteClass(false);
      goBack();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Gagal menghapus kelas.');
      setConfirmDeleteClass(false);
    } finally {
      setBusy(false);
    }
  }

  const encodedClassId = encodeURIComponent(classId);

  let body;
  if (authLoading) {
    body = <EmptyNote text="Memeriksa akses akun..." />;
  } else if (!profile || !isAuthorized) {
    body = <EmptyNote text="Halaman Detail Kelas hanya dapat diakses oleh Asisten Lab (Aslab)." />;
  } else if (!kelas) {
    body = (
      <EmptyNote text={catalog.loading ? 'Memuat kelas...' : `Kelas dengan ID "${classId}" tidak ditemukan.`} />
    );
  } else {
    body = (
      <>
        <DetailHeading
          title={classDisplayName(mk, kelas)}
          chip={
            <View style={styles.headingActions}>
              <ActionSquare
                icon="editBold"
                label={`Edit kelas ${kelas.kode}`}
                size={46}
                round
                onPress={() => {
                  setEditError('');
                  setNotice('');
                  setEditVisible(true);
                }}
              />
              <ActionSquare
                icon="deleteBold"
                label={`Hapus kelas ${kelas.kode}`}
                color={C.red}
                size={46}
                round
                onPress={() => setConfirmDeleteClass(true)}
              />
            </View>
          }
        />
        <PillStack>
          <InfoPill icon={<BookBoldIcon size={14} color={C.ink} />} text={kelas.kode} />
          <InfoPill icon="timeBold" text={jadwalLabel(kelas.jadwal)} />
          <InfoPill icon="locationBold" text={room?.nama ?? 'Ruangan tidak ditemukan'} />
          {members && byRole.asprak.length === 0 ? (
            <InfoPill icon="lateBold" label="" value="Kelas ini belum punya Asprak" valueColor={C.red} />
          ) : null}
        </PillStack>

        <View style={styles.tabs}>
          <PillTabsBar<ClassMemberRole>
            options={[
              { key: 'praktikan', label: `Praktikan (${byRole.praktikan.length})` },
              { key: 'asprak', label: `Asprak (${byRole.asprak.length})` },
            ]}
            value={activeTab}
            onChange={setActiveTab}
          />
        </View>

        {/* Tambah anggota sesuai tab aktif. */}
        <View style={styles.toolbar}>
          <PillButton
            label={`Tambah ${roleLabel}`}
            icon="plus"
            onPress={() => {
              setNotice('');
              setAddVisible(true);
            }}
          />
        </View>

        <View style={styles.searchBar}>
          <MemberSearchBar query={search.query} onQuery={search.setQuery} sort={search.sort} onSort={search.setSort} />
        </View>

        {notice ? (
          <Pressable onPress={() => setNotice('')} accessibilityRole="button" style={[styles.errorBanner, styles.noticeBanner]}>
            <Text style={[styles.errorText, styles.noticeText]}>{notice}</Text>
            <Text style={[styles.errorAction, styles.noticeText]}>Tutup</Text>
          </Pressable>
        ) : null}

        {pageError ? (
          <Pressable onPress={handleRetry} accessibilityRole="button" style={styles.errorBanner}>
            <Text style={styles.errorText}>{pageError}</Text>
            <Text style={styles.errorAction}>Coba Lagi</Text>
          </Pressable>
        ) : null}

        <View style={styles.list}>
          {members === null ? (
            <EmptyNote text="Memuat daftar anggota..." />
          ) : (
            <PagedList
              items={search.filtered}
              keyOf={(member) => member.id}
              estimatedHeight={56}
              min={2}
              resetKey={`${activeTab}|${search.resetKey}`}
              empty={
                search.query
                  ? `Tidak ada ${roleLabel} yang cocok`
                  : `Belum ada ${roleLabel} aktif. Tekan Tambah ${roleLabel} untuk mendaftarkan.`
              }
              renderItem={(member, onLayout) => {
                const user = usersMap.byUid.get(member.userId);
                const name = user?.nama || `UID: ${member.userId}`;
                return (
                  <PersonCard
                    name={name}
                    nim={user?.nim ?? null}
                    onLayout={onLayout}
                    detail={
                      user?.email ? (
                        <Text style={styles.email} numberOfLines={1}>
                          {user.email}
                        </Text>
                      ) : null
                    }
                    rightInset={4}
                    right={
                      <>
                        <ActionSquare
                          icon="logout"
                          label={`Pindahkan ${name} ke kelas lain`}
                          size={46}
                          round
                          onPress={() => {
                            setNotice('');
                            setTransferTarget(member);
                          }}
                        />
                        <ActionSquare
                          icon="deleteBold"
                          label={`Keluarkan ${name} dari kelas`}
                          color={C.red}
                          size={46}
                          round
                          onPress={() => setRemoveTarget(member)}
                        />
                      </>
                    }
                  />
                );
              }}
            />
          )}
        </View>
      </>
    );
  }

  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <HistoryHeader title="Detail Kelas" art="rectangles" onBack={goBack} />

      <View style={[styles.body, { paddingBottom: insets.bottom + BOTTOM_GAP }]}>{body}</View>

      {kelas ? (
        <AddMemberModal
          visible={addVisible}
          role={activeTab}
          kelas={kelas}
          onClose={() => setAddVisible(false)}
          onBulk={() => {
            setAddVisible(false);
            router.push(`/aslab/${activeTab}-insert?classId=${encodedClassId}` as Href);
          }}
        />
      ) : null}

      <ClassFormModal
        visible={editVisible}
        kelas={kelas}
        defaultPeriode={kelas?.periode ?? ''}
        mataKuliah={catalog.mataKuliah}
        rooms={catalog.rooms}
        saving={busy}
        submitError={editError}
        onClose={() => {
          if (!busy) setEditVisible(false);
        }}
        onSubmit={(input) => void saveClass(input)}
      />

      {kelas && transferTarget ? (
        <TransferMemberModal
          visible
          role={transferTarget.peran}
          userId={transferTarget.userId}
          memberName={usersMap.byUid.get(transferTarget.userId)?.nama || transferTarget.userId}
          source={kelas}
          classes={catalog.classes}
          mataKuliahById={catalog.mataKuliahById}
          roomById={catalog.roomById}
          onClose={() => setTransferTarget(null)}
          onDone={(message) => {
            setTransferTarget(null);
            setNotice(message);
          }}
        />
      ) : null}

      <ConfirmModal
        visible={removeTarget !== null}
        title="Keluarkan Anggota?"
        message={
          removeTarget
            ? `${usersMap.byUid.get(removeTarget.userId)?.nama || removeTarget.userId} akan dikeluarkan dari ${kelas?.kode ?? 'kelas ini'}.`
            : ''
        }
        confirmText={busy ? 'Memproses...' : 'Keluarkan'}
        cancelText="Batal"
        destructive
        onConfirm={() => void confirmRemove()}
        onCancel={() => {
          if (!busy) setRemoveTarget(null);
        }}
      />
      <ConfirmModal
        visible={confirmDeleteClass}
        title="Hapus Kelas?"
        message={`Kelas ${kelas?.kode ?? ''} akan dihapus permanen.`}
        confirmText={busy ? 'Menghapus...' : 'Hapus'}
        cancelText="Batal"
        destructive
        onConfirm={() => void removeClass()}
        onCancel={() => {
          if (!busy) setConfirmDeleteClass(false);
        }}
      />
    </View>
  );
}

/** Tombol pil setinggi tombol filter: oranye penuh, bergaris oranye, atau bergaris merah. */
function PillButton({
  label,
  onPress,
  variant = 'filled',
  icon,
}: {
  label: string;
  onPress: () => void;
  variant?: 'filled' | 'outline' | 'danger';
  icon?: 'plus';
}) {
  const filled = variant === 'filled';
  const color = variant === 'danger' ? C.red : filled ? C.white : C.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        filled ? styles.pillFilled : { borderColor: variant === 'danger' ? C.red : C.accent },
        pressed && styles.pressed,
      ]}
    >
      {icon === 'plus' ? (
        <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
          <Path d="M12 5V19M5 12H19" stroke={color} strokeWidth={2.4} strokeLinecap="round" />
        </Svg>
      ) : null}
      <Text style={[styles.pillText, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: {
    backgroundColor: PAGE_BG,
    flex: 1,
  },
  body: {
    flex: 1,
    paddingHorizontal: ASPRAK_H_PADDING,
    paddingTop: 26,
  },
  tabs: {
    marginTop: 22,
  },
  headingActions: {
    flexDirection: 'row',
    gap: 6,
  },
  searchBar: {
    marginTop: 10,
  },
  toolbar: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'flex-end',
    marginTop: 12,
  },
  pill: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 17,
    borderWidth: 1,
    flexDirection: 'row',
    flexShrink: 1,
    gap: 5,
    height: 34,
    paddingHorizontal: 12,
  },
  pillFilled: {
    backgroundColor: C.accent,
    borderColor: C.accent,
  },
  pillText: {
    flexShrink: 1,
    fontFamily: FONT.semibold,
    fontSize: 12.5,
    letterSpacing: -0.3,
  },
  pressed: {
    opacity: 0.72,
  },
  errorBanner: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: C.red,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  errorText: {
    color: C.red,
    flex: 1,
    fontFamily: FONT.medium,
    fontSize: 12,
    lineHeight: 16,
  },
  noticeBanner: {
    borderColor: C.green,
  },
  noticeText: {
    color: C.green,
  },
  errorAction: {
    color: C.red,
    fontFamily: FONT.bold,
    fontSize: 12,
  },
  list: {
    flex: 1,
    marginTop: 12,
  },
  email: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 11,
    letterSpacing: -0.2,
    lineHeight: 14,
  },
});
