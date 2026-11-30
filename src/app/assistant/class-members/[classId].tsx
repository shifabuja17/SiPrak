import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { jadwalLabel } from '@/features/academic/mappers';
import { subscribeClassRoster, type RosterEntry } from '@/features/academic/services/roster-service';
import {
  ASPRAK_COLORS as C,
  ASPRAK_H_PADDING,
  EmptyNote,
  PagedList,
  PersonCard,
} from '@/features/assistant/components/asprak-ui';
import MemberSearchBar, { useMemberSearch } from '@/features/assistant/components/member-search-bar';
import { useAssistantSessions } from '@/features/assistant/state/assistant-sessions-context';
import HistoryHeader from '@/features/praktikan/components/history-header';
import { DetailHeading, InfoPill, PillStack } from '@/features/praktikan/components/session-detail-ui';

const BOTTOM_GAP = 24;

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/assistant/praktikum');
}

/**
 * Daftar Praktikan (Figma "DAFTAR PRAKTIKAN"): nama kelas, jadwal & ruangan, lalu praktikan
 * kelas itu per halaman. Penambahan dan pemindahan peserta dilakukan Aslab.
 */
export default function ClassMembersScreen() {
  const params = useLocalSearchParams<{ classId: string }>();
  const classId = typeof params.classId === 'string' ? params.classId : '';
  const insets = useSafeAreaInsets();
  const { classById, className, roomById, loading: contextLoading } = useAssistantSessions();
  const kelas = classById.get(classId) ?? null;

  const [roster, setRoster] = useState<RosterEntry[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!kelas) return;
    return subscribeClassRoster(kelas.id, setRoster, (err) => setError(err.message), undefined);
  }, [kelas]);

  const praktikan = useMemo(() => (roster ?? []).filter((item) => item.peran === 'praktikan'), [roster]);
  const search = useMemberSearch(praktikan, (member) => member.nama, (member) => member.nim);

  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <HistoryHeader title="Daftar Praktikan" onBack={goBack} />

      <View style={[styles.body, { paddingBottom: insets.bottom + BOTTOM_GAP }]}>
        {!kelas ? (
          <EmptyNote
            text={contextLoading ? 'Memuat data kelas...' : 'Kelas ini tidak ada atau bukan kelas yang kamu ampu.'}
          />
        ) : (
          <>
            <DetailHeading title={className(kelas.id)} />
            <PillStack>
              <View style={styles.pillRow}>
                <InfoPill icon="timeBold" text={jadwalLabel(kelas.jadwal)} />
                <InfoPill icon="locationBold" text={roomById.get(kelas.labId)?.nama ?? 'Ruangan belum diatur'} />
              </View>
            </PillStack>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle} accessibilityRole="header">
                Daftar Praktikan
              </Text>
              {roster ? <CountPill count={praktikan.length} /> : null}
            </View>

            <View style={styles.searchBar}>
              <MemberSearchBar
                query={search.query}
                onQuery={search.setQuery}
                sort={search.sort}
                onSort={search.setSort}
              />
            </View>

            {roster === null ? (
              <EmptyNote text={error ? `Daftar praktikan gagal dimuat. ${error}` : 'Memuat daftar praktikan...'} />
            ) : (
              <PagedList
                items={search.filtered}
                keyOf={(member) => member.uid}
                estimatedHeight={56}
                min={3}
                resetKey={search.resetKey}
                empty={search.query ? 'Tidak ada praktikan yang cocok' : 'Aslab belum menambahkan praktikan ke kelas ini.'}
                renderItem={(member, onLayout) => (
                  <PersonCard name={member.nama} nim={member.nim} onLayout={onLayout} />
                )}
              />
            )}
          </>
        )}
      </View>
    </View>
  );
}

function CountPill({ count }: { count: number }) {
  return (
    <View style={styles.countPill}>
      <Text style={styles.countText}>{count} Praktikan</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  searchBar: {
    marginBottom: 10,
  },
  page: {
    backgroundColor: PAGE_BG,
    flex: 1,
  },
  body: {
    flex: 1,
    paddingHorizontal: ASPRAK_H_PADDING,
    paddingTop: 26,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
    marginTop: 26,
  },
  sectionTitle: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 24,
    letterSpacing: -1.2,
  },
  countPill: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#D1D1D6',
    borderRadius: 12,
    borderWidth: 1,
    height: 22,
    justifyContent: 'center',
    paddingHorizontal: 9,
  },
  countText: {
    color: C.ink,
    fontFamily: FONT.semibold,
    fontSize: 9,
    letterSpacing: -0.2,
  },
});
