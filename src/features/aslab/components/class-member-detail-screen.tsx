import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import SegmentedTabs from '@/components/common/SegmentedTabs';
import { FONT } from '@/constants/fonts';
import { useAuth } from '@/context/AuthContext';
import { buildUsersLookupMap, type UsersLookupMap } from '@/features/bulk';
import {
  BackLink,
  Chip,
  MetaLine,
  PillButton,
  ScreenTitle,
  SoftCard,
  TAB_BAR_SPACE,
  UI,
} from '@/features/praktikan/ui/praktikan-ui';
import ConfirmModal from '@/components/common/ConfirmModal';
import { useAcademicCatalog } from '@/features/academic/hooks/use-academic-catalog';
import { classDisplayName, jadwalLabel } from '@/features/academic/mappers';
import {
  deactivateClassMember,
  loadUsersLookupMap,
  subscribeActiveClassMembers,
} from '@/features/academic/services/class-member-service';
import type { ClassMember, ClassMemberRole } from '@/features/academic/types';
import { isAslabRole } from '@/types/user';
import { EMPTY_CARD, EMPTY_TEXT, EMPTY_TITLE } from '@/components/common/empty-card';

const ROLE_TABS: { key: ClassMemberRole; label: string }[] = [
  { key: 'praktikan', label: 'Praktikan Aktif' },
  { key: 'asprak', label: 'Asprak Aktif' },
];

const EMPTY_USERS_MAP: UsersLookupMap = buildUsersLookupMap([]);

/**
 * Detail anggota satu kelas (Aslab): Praktikan & Asprak aktif dari `classMembers`,
 * plus akses tambah, pindah, dan keluarkan anggota.
 */
export default function ClassMemberDetailScreen() {
  const { classId: routeClassId } = useLocalSearchParams<{ classId: string }>();
  const classId =
    (Array.isArray(routeClassId) ? routeClassId[0] : routeClassId)?.trim() ?? '';

  const { profile, loading: authLoading } = useAuth();
  const isAuthorized = isAslabRole(profile?.role);

  const catalog = useAcademicCatalog(isAuthorized);
  const kelas = catalog.classById.get(classId) ?? null;
  const mk = kelas ? catalog.mataKuliahById.get(kelas.mataKuliahId) : undefined;
  const room = kelas ? catalog.roomById.get(kelas.labId) : undefined;
  const labLoading = catalog.loading;
  const [members, setMembers] = useState<ClassMember[]>([]);
  const [removeTarget, setRemoveTarget] = useState<ClassMember | null>(null);
  const [removing, setRemoving] = useState(false);
  const [membersLoading, setMembersLoading] = useState(true);
  const [usersMap, setUsersMap] = useState<UsersLookupMap>(EMPTY_USERS_MAP);
  const [pageError, setPageError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ClassMemberRole>('praktikan');
  const [retryNonce, setRetryNonce] = useState(0);

  const handleRetry = useCallback(() => {
    setPageError(null);
    setRetryNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (authLoading || !isAuthorized) return;

    if (!classId) {
      setMembers([]);
      setMembersLoading(false);
      setPageError('ID kelas tidak valid.');
      return;
    }

    let active = true;
    setMembersLoading(true);
    setPageError(null);

    const unsubMembers = subscribeActiveClassMembers(
      classId,
      (nextMembers) => {
        if (!active) return;
        setMembers(nextMembers);
        setMembersLoading(false);
      },
      (err) => {
        if (!active) return;
        setPageError(err.message);
        setMembersLoading(false);
      },
    );

    loadUsersLookupMap()
      .then((map) => {
        if (!active) return;
        setUsersMap(map);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setPageError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat detail profil anggota.',
        );
      });

    return () => {
      active = false;
      unsubMembers();
    };
  }, [authLoading, isAuthorized, classId, retryNonce]);

  async function confirmRemove() {
    const target = removeTarget;
    if (!target) return;
    try {
      setRemoving(true);
      await deactivateClassMember(target.classId, target.userId);
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Gagal mengeluarkan anggota.');
    } finally {
      setRemoving(false);
      setRemoveTarget(null);
    }
  }

  const praktikanMembers = useMemo(
    () =>
      members.filter(
        (member) => member.aktif && member.peran === 'praktikan',
      ),
    [members],
  );

  const asprakMembers = useMemo(
    () =>
      members.filter(
        (member) => member.aktif && member.peran === 'asprak',
      ),
    [members],
  );

  const visibleMembers =
    activeTab === 'praktikan'
      ? praktikanMembers
      : asprakMembers;

  if (authLoading) {
    return (
      <SafeAreaView style={styles.centered}>
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="large" color={UI.ink} />
        <Text style={styles.mutedText}>Memeriksa akses akun...</Text>
      </SafeAreaView>
    );
  }

  if (!profile || !isAuthorized) {
    return (
      <SafeAreaView style={styles.centered}>
        <StatusBar barStyle="dark-content" />
        <Text style={styles.deniedTitle}>Akses Ditolak</Text>
        <Text style={styles.mutedText}>
          Halaman Detail Anggota Kelas hanya dapat diakses oleh Asisten Lab (Aslab).
        </Text>
        <PillButton label="Kembali" onPress={() => router.back()} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="dark-content" />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <BackLink label="Kembali" onPress={() => router.back()} />

        <ScreenTitle
          title={kelas?.kode ?? (labLoading ? 'Memuat Kelas...' : 'Detail Kelas')}
          subtitle={kelas ? classDisplayName(mk, kelas) : 'Pantau Praktikan dan Asprak aktif lalu kelola anggota kelas.'}
        />

        {pageError ? (
          <SoftCard style={styles.errorCard}>
            <Text style={styles.errorText}>{pageError}</Text>
            <PillButton
              label="Muat Ulang"
              variant="outline"
              onPress={handleRetry}
            />
          </SoftCard>
        ) : null}

        {kelas ? (
          <SoftCard style={styles.infoCard}>
            <View style={styles.badgeRow}>
              <Chip label={kelas.periode} tone="accent" />
              <Chip
                label={`${praktikanMembers.length} Praktikan`}
                tone="dark"
              />
              <Chip label={`${asprakMembers.length} Asprak`} tone="soft" />
            </View>

            <MetaLine icon="place" color={UI.muted} textStyle={styles.metaText}>
              {room?.nama ?? 'Ruangan tidak ditemukan'}
            </MetaLine>
            <MetaLine icon="time" color={UI.muted} textStyle={styles.metaText}>
              {jadwalLabel(kelas.jadwal)}
            </MetaLine>
            {asprakMembers.length === 0 ? (
              <Text style={styles.warnText}>Kelas ini belum punya Asprak pengampu.</Text>
            ) : null}
          </SoftCard>
        ) : !labLoading ? (
          <SoftCard style={styles.errorCard}>
            <Text style={styles.errorText}>
              Kelas dengan ID &quot;{classId}&quot; tidak ditemukan.
            </Text>
          </SoftCard>
        ) : null}

        {/* DUA TOMBOL AKSI TERPISAH: TAMBAH PRAKTIKAN & TAMBAH ASPRAK */}
        <SoftCard style={styles.actionsCard}>
          <Text style={styles.sectionHeading}>Tambah Anggota Kelas</Text>
          <View style={styles.actionRow}>
            <PillButton
              label="Tambah Praktikan"
              variant="accent"
              disabled={!kelas}
              onPress={() =>
                router.push(
                  `/aslab/praktikan-insert?classId=${encodeURIComponent(classId)}` as Href,
                )
              }
              style={styles.actionButton}
            />
            <PillButton
              label="Tambah Asprak"
              variant="dark"
              disabled={!kelas}
              onPress={() =>
                router.push(
                  `/aslab/asprak-insert?classId=${encodeURIComponent(classId)}` as Href,
                )
              }
              style={styles.actionButton}
            />
          </View>

          <Text style={styles.sectionSubheading}>
            Pindahkan Anggota Kelas
          </Text>
          <View style={styles.actionRow}>
            <PillButton
              label="Pindah Praktikan"
              variant="outline"
              disabled={!kelas}
              onPress={() =>
                router.push(
                  `/aslab/transfer-praktikan?classId=${encodeURIComponent(classId)}` as Href,
                )
              }
              style={styles.actionButton}
            />
            <PillButton
              label="Pindah Asprak"
              variant="outline"
              disabled={!kelas}
              onPress={() =>
                router.push(
                  `/aslab/transfer-asprak?classId=${encodeURIComponent(classId)}` as Href,
                )
              }
              style={styles.actionButton}
            />
          </View>
        </SoftCard>

        <SegmentedTabs
          options={ROLE_TABS}
          value={activeTab}
          onChange={setActiveTab}
        />

        {membersLoading && visibleMembers.length === 0 ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={UI.ink} />
            <Text style={styles.mutedText}>Memuat daftar anggota aktif...</Text>
          </View>
        ) : visibleMembers.length === 0 ? (
          <SoftCard style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>
              Belum Ada{' '}
              {activeTab === 'praktikan' ? 'Praktikan' : 'Asprak'}{' '}
              Aktif
            </Text>
            <Text style={styles.emptyText}>
              Gunakan tombol &quot;
              {activeTab === 'praktikan'
                ? 'Tambah Praktikan'
                : 'Tambah Asprak'}
              &quot; di atas untuk mendaftarkan anggota ke kelas ini.
            </Text>
          </SoftCard>
        ) : (
          visibleMembers.map((member) => {
            const userInfo = usersMap.byUid.get(member.userId);
            return (
              <SoftCard key={member.id} style={styles.memberCard}>
                <View style={styles.memberTop}>
                  <View style={styles.memberIdentity}>
                    <Text style={styles.memberName}>
                      {userInfo?.nama || `UID: ${member.userId}`}
                    </Text>
                    <Text style={styles.memberMeta}>
                      {userInfo?.email ?? 'Memuat email...'}
                      {userInfo?.nim ? ` • NIM: ${userInfo.nim}` : ''}
                    </Text>
                  </View>
                  <Chip
                    label={
                      member.peran === 'asprak'
                        ? 'ASPRAK AKTIF'
                        : 'PRAKTIKAN AKTIF'
                    }
                    tone={
                      member.peran === 'asprak'
                        ? 'dark'
                        : 'accent'
                    }
                  />
                </View>
                <PillButton
                  label="Keluarkan dari Kelas"
                  variant="outline"
                  onPress={() => setRemoveTarget(member)}
                />
              </SoftCard>
            );
          })
        )}
      </ScrollView>
      <ConfirmModal
        visible={removeTarget !== null}
        title="Keluarkan Anggota?"
        message={
          removeTarget
            ? `${usersMap.byUid.get(removeTarget.userId)?.nama || removeTarget.userId} akan dinonaktifkan dari ${kelas?.kode ?? 'kelas ini'}. Riwayat presensinya tetap tersimpan.`
            : ''
        }
        confirmText={removing ? 'Memproses...' : 'Keluarkan'}
        cancelText="Batal"
        destructive
        onConfirm={() => void confirmRemove()}
        onCancel={() => {
          if (!removing) setRemoveTarget(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  warnText: {
    color: UI.danger,
    fontFamily: FONT.semibold,
    fontSize: 12,
  },
  safeArea: {
    backgroundColor: UI.page,
    flex: 1,
  },
  centered: {
    alignItems: 'center',
    backgroundColor: UI.page,
    flex: 1,
    gap: 12,
    justifyContent: 'center',
    padding: 24,
  },
  deniedTitle: {
    color: UI.ink,
    fontFamily: FONT.extrabold,
    fontSize: 20,
  },
  scrollContent: {
    gap: 14,
    paddingBottom: TAB_BAR_SPACE,
    paddingHorizontal: UI.padding,
    paddingTop: 12,
  },
  infoCard: {
    gap: 8,
    padding: 16,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaText: {
    color: UI.muted,
    fontFamily: FONT.medium,
    fontSize: 13,
  },
  metaSubtext: {
    color: UI.muted,
    fontFamily: FONT.regular,
    fontSize: 12,
  },
  actionsCard: {
    gap: 10,
    padding: 16,
  },
  sectionHeading: {
    color: UI.ink,
    fontFamily: FONT.extrabold,
    fontSize: 15,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionButton: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 10,
  },
  sectionSubheading: {
    color: UI.muted,
    fontFamily: FONT.bold,
    fontSize: 12,
    marginTop: 4,
  },
  loadingBox: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 24,
  },
  emptyCard: {
    ...EMPTY_CARD,
  },
  emptyTitle: {
    ...EMPTY_TITLE,
  },
  emptyText: {
    ...EMPTY_TEXT,
  },
  mutedText: {
    color: UI.muted,
    fontFamily: FONT.regular,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  errorCard: {
    borderColor: UI.danger,
    gap: 10,
  },
  errorText: {
    color: UI.danger,
    fontFamily: FONT.semibold,
    fontSize: 13,
  },
  memberCard: {
    gap: 6,
    padding: 16,
  },
  memberTop: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
  },
  memberIdentity: {
    flex: 1,
    gap: 3,
  },
  memberName: {
    color: UI.ink,
    fontFamily: FONT.extrabold,
    fontSize: 15,
  },
  memberMeta: {
    color: UI.muted,
    fontFamily: FONT.regular,
    fontSize: 12,
  },
});
