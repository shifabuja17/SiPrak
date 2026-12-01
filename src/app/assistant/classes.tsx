import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StatusBar, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { useTabBarOverlap } from '@/components/app-tabs';
import { useInTab } from '@/components/common/tab-screen';
import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { courseKeyFromCode, jadwalLabel } from '@/features/academic/mappers';
import { subscribeActiveClassMembers } from '@/features/academic/services/class-member-service';
import type { PracticumClass } from '@/features/academic/types';
import {
  ActionSquare,
  ASPRAK_COLORS as C,
  ASPRAK_H_PADDING,
  EmptyNote,
  MetaItem,
  PagedList,
} from '@/features/assistant/components/asprak-ui';
import { useAssistantSessions } from '@/features/assistant/state/assistant-sessions-context';
import FilterDropdown, { type FilterOption } from '@/features/praktikan/components/filter-dropdown';
import HistoryHeader from '@/features/praktikan/components/history-header';
import { BookIcon } from '@/features/praktikan/components/praktikan-home-icons';

const ALL = 'all';
/** Jarak tombol halaman ke navbar melayang. */
const NAVBAR_GAP = 40;

/**
 * Praktikum & Praktikan (Figma "PRAKTIKUM & PRAKTIKAN"): kelas yang diampu dengan jadwal,
 * ruangan, dan jumlah praktikan. Tombol peserta membuka Daftar Praktikan kelas itu.
 * Kelas, jadwal, dan peserta dikelola Aslab; Asprak hanya melihat.
 */
export default function AssistantClassesScreen() {
  const inTab = useInTab();
  const tabBarOverlap = useTabBarOverlap();
  const { classes, className, roomById, loading, error } = useAssistantSessions();
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [classFilter, setClassFilter] = useState(ALL);

  const classKey = classes.map((item) => item.id).join('|');
  useEffect(() => {
    const unsubscribers = classes.map((kelas) =>
      subscribeActiveClassMembers(
        kelas.id,
        (members) => setCounts((previous) => ({ ...previous, [kelas.id]: members.length })),
        () => {},
        'praktikan',
      ),
    );
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classKey]);

  // Filter per mata kuliah ("PPK"), bukan per kelas ("PPK-D1").
  const classOptions = useMemo<FilterOption[]>(() => {
    const keys = [...new Set(classes.map((kelas) => courseKeyFromCode(kelas.kode) ?? kelas.kode))].sort((a, b) =>
      a.localeCompare(b, 'id'),
    );
    return [{ value: ALL, label: 'Semua Kelas' }, ...keys.map((key) => ({ value: key, label: key }))];
  }, [classes]);
  const visible =
    classFilter === ALL ? classes : classes.filter((kelas) => (courseKeyFromCode(kelas.kode) ?? kelas.kode) === classFilter);

  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <HistoryHeader
        title="Praktikum & Praktikan"
        onBack={inTab ? undefined : () => router.back()}
      />

      <View style={styles.filters}>
        <FilterDropdown
          accessibilityLabel="Filter kelas"
          icon={<BookIcon size={14} color={C.accent} />}
          label={classFilter === ALL ? 'Kelas' : classFilter}
          options={classOptions}
          value={classFilter}
          onChange={setClassFilter}
        />
      </View>

      <View style={[styles.body, { paddingBottom: (inTab ? tabBarOverlap : 0) + NAVBAR_GAP }]}>
        {loading ? (
          <EmptyNote text="Memuat data kelas..." />
        ) : error ? (
          <EmptyNote text={`Kelas gagal dimuat. ${error}`} />
        ) : (
          <PagedList
            items={visible}
            keyOf={(kelas) => kelas.id}
            estimatedHeight={78}
            min={3}
            resetKey={classFilter}
            empty="Kamu belum ditugaskan ke kelas mana pun. Hubungi Aslab."
            renderItem={(kelas, onLayout) => (
              <ClassCard
                kelas={kelas}
                title={`${className(kelas.id)} (${kelas.kode})`}
                roomName={roomById.get(kelas.labId)?.nama ?? 'Ruangan belum diatur'}
                count={counts[kelas.id]}
                onLayout={onLayout}
              />
            )}
          />
        )}
      </View>
    </View>
  );
}

function ClassCard({
  kelas,
  title,
  roomName,
  count,
  onLayout,
}: {
  kelas: PracticumClass;
  title: string;
  roomName: string;
  count: number | undefined;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  return (
    <View style={styles.card} onLayout={onLayout}>
      <View style={styles.cardText}>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.metaRow}>
          <MetaItem icon="timeBold" text={jadwalLabel(kelas.jadwal)} />
          <MetaItem icon="locationBold" text={roomName} />
          <MetaItem icon="participantsBold" text={count === undefined ? '...' : `${count} Praktikan`} />
        </View>
      </View>
      {/* Kelas tanpa praktikan tidak punya daftar untuk dibuka. */}
      {count ? (
        <ActionSquare
          icon="participantsBold"
          label={`Lihat daftar praktikan ${kelas.kode}`}
          onPress={() => router.push({ pathname: '/assistant/class-members/[classId]', params: { classId: kelas.id } })}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    backgroundColor: PAGE_BG,
    flex: 1,
  },
  filters: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 14,
    paddingHorizontal: ASPRAK_H_PADDING,
  },
  body: {
    flex: 1,
    marginTop: 12,
    paddingHorizontal: ASPRAK_H_PADDING,
  },
  card: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 76,
    paddingLeft: 16,
    paddingRight: 12,
    paddingVertical: 14,
  },
  cardText: {
    flex: 1,
    gap: 6,
  },
  cardTitle: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 14,
    letterSpacing: -0.3,
    lineHeight: 18,
  },
  metaRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 12,
    rowGap: 3,
  },
});
