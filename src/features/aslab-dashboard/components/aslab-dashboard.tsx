import { useMemo, useState, type ReactNode } from 'react';
import { StatusBar, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTabBarOverlap } from '@/components/app-tabs';
import { FigmaIcon } from '@/components/common/FigmaIcon';
import { PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import type { FineStatus } from '@/features/payments/types';
import FilterDropdown from '@/features/praktikan/components/filter-dropdown';
import { useFitCount } from '@/features/praktikan/hooks/use-fit-count';

import type { AslabDashboardData, DashFine, DashSession, DashSessionStatus } from '../hooks/use-aslab-dashboard';
import type { SessionStats } from '../hooks/use-session-stats';
import { inRange, PERIOD_LABEL, PERIOD_OPTIONS, periodRange, type Period } from '../period';
import {
  C,
  CountCard,
  CountPill,
  EmptyCard,
  FineRow,
  FineSplitCard,
  FineTotalCard,
  Greeting,
  Meta,
  PillTabsBar,
  SectionHeader,
  SessionCard,
  StatusCount,
  type ChipSpec,
} from './dashboard-ui';

/**
 * Dashboard Aslab (FR-27–FR-30) sesuai Figma "BERANDA ASLAB":
 * - Ringkasan: jumlah laboratorium & praktikan, jumlah sesi per status, sesi berlangsung.
 * - Jadwal: sesi pada periode terpilih dengan status, waktu & lokasi.
 * - Riwayat: Kegiatan (sesi selesai + rekap kehadiran) dan Denda (total, terbayar, belum).
 * Halaman tidak digulir; jumlah kartu per halaman menyesuaikan ruang di atas navbar.
 */

const TIME_ZONE = 'Asia/Jakarta';
const CARD_GAP = 6;
const NAVBAR_GAP = 16;

type MainTab = 'summary' | 'schedule' | 'history';
type HistoryTab = 'activity' | 'fines';

const SESSION_CHIP: Record<DashSessionStatus, ChipSpec> = {
  berlangsung: { label: 'BERLANGSUNG', bg: C.accent, fg: C.white },
  belum: { label: 'BELUM DIBUKA', bg: C.chipGrey, fg: C.muted, outline: true },
  selesai: { label: 'SELESAI', bg: C.chipGrey, fg: C.muted, outline: true },
};

const FINE_CHIP: Record<FineStatus, ChipSpec> = {
  unpaid: { label: 'BELUM DIBAYAR', bg: C.red, fg: C.white },
  pending: { label: 'MENUNGGU', bg: C.yellow, fg: C.ink },
  paid: { label: 'LUNAS', bg: C.green, fg: C.white },
  failed: { label: 'GAGAL', bg: C.red, fg: C.white },
  expired: { label: 'KEDALUWARSA', bg: C.chipGrey, fg: C.muted, outline: true },
  waived: { label: 'DIBEBASKAN', bg: C.chipGrey, fg: C.muted, outline: true },
};

const STATUS_ORDER: Record<DashSessionStatus, number> = { berlangsung: 0, belum: 1, selesai: 2 };

function clock(date: Date): string {
  return date
    .toLocaleTimeString('id-ID', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false })
    .replace('.', ':');
}

function timeRange(session: DashSession): string {
  if (!session.start) return '-';
  return session.end ? `${clock(session.start)} - ${clock(session.end)} WIB` : `${clock(session.start)} WIB`;
}

/** "Selasa, 24 November · 13:00 - 15:00 WIB" */
function sessionLine(session: DashSession | undefined): string {
  if (!session?.start) return 'Jadwal belum tersedia';
  const day = session.start.toLocaleDateString('id-ID', {
    timeZone: TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return `${day} · ${timeRange(session)}`;
}

/** "24, November 2026" (format sapaan pada desain). */
function greetingDate(date: Date): string {
  const day = date.toLocaleDateString('id-ID', { timeZone: TIME_ZONE, day: 'numeric' });
  const monthYear = date.toLocaleDateString('id-ID', { timeZone: TIME_ZONE, month: 'long', year: 'numeric' });
  return `${day}, ${monthYear}`;
}

function rupiah(amount: number): string {
  return `Rp${Math.round(amount).toLocaleString('id-ID')}`;
}

/** Daftar berhalaman yang mengisi sisa layar (lihat useFitCount). */
function usePaged<T>(items: readonly T[], estimate: number, resetKey: string) {
  const [page, setPage] = useState(0);
  const { count, onAreaLayout, itemLayout } = useFitCount(estimate, CARD_GAP, { fallback: 1, resetKey });
  const pageCount = Math.max(1, Math.ceil(items.length / count));
  const current = Math.min(page, pageCount - 1);
  return {
    visible: items.slice(current * count, (current + 1) * count),
    page: current,
    pageCount,
    setPage,
    onAreaLayout,
    itemLayout,
  };
}

function ListArea({ onLayout, children }: { onLayout: (event: LayoutChangeEvent) => void; children: ReactNode }) {
  return (
    <View style={styles.listArea} onLayout={onLayout}>
      {children}
    </View>
  );
}

function PeriodFilter({ value, onChange }: { value: Period; onChange: (period: Period) => void }) {
  return (
    <FilterDropdown
      accessibilityLabel="Filter waktu"
      icon={<FigmaIcon name="time" size={14} color={C.accent} />}
      label={`Waktu: ${PERIOD_LABEL[value]}`}
      options={PERIOD_OPTIONS}
      value={value}
      onChange={(next) => onChange(next as Period)}
    />
  );
}

export default function AslabDashboard({
  name,
  data,
  useStats,
  useNames,
  now: nowProp,
}: {
  name: string;
  data: AslabDashboardData;
  /** Rekap kehadiran untuk sesi yang tampil (hook; disuntik agar bisa diganti data contoh). */
  useStats: (sessions: readonly { id: string; classId: string | null }[]) => Record<string, SessionStats>;
  /** Nama praktikan per UID untuk daftar tagihan (hook). */
  useNames: (userIds: readonly string[]) => Record<string, string>;
  now?: Date;
}) {
  const tabBarOverlap = useTabBarOverlap();
  const [tab, setTab] = useState<MainTab>('summary');
  // Satu acuan "sekarang" per tampilan agar rentang periode tidak berubah tiap render.
  const [now] = useState(() => nowProp ?? new Date());

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="dark-content" />
      <View style={[styles.content, { paddingBottom: tabBarOverlap + NAVBAR_GAP }]}>
        <Greeting name={name} date={greetingDate(now)} />
        <PillTabsBar<MainTab>
          options={[
            { key: 'summary', label: 'Ringkasan' },
            { key: 'schedule', label: 'Jadwal' },
            { key: 'history', label: 'Riwayat' },
          ]}
          value={tab}
          onChange={setTab}
        />

        {data.errors.length ? (
          <Text style={styles.errorText} accessibilityRole="alert" numberOfLines={2}>
            {data.errors.join(' ')}
          </Text>
        ) : null}

        {tab === 'summary' ? (
          <SummaryTab data={data} now={now} useStats={useStats} />
        ) : tab === 'schedule' ? (
          <ScheduleTab data={data} now={now} />
        ) : (
          <HistoryTab data={data} now={now} useStats={useStats} useNames={useNames} />
        )}
      </View>
    </SafeAreaView>
  );
}

// ==========================================
// RINGKASAN (FR-27, FR-28)
// ==========================================

function SummaryTab({
  data,
  now,
  useStats,
}: {
  data: AslabDashboardData;
  now: Date;
  useStats: (sessions: readonly { id: string; classId: string | null }[]) => Record<string, SessionStats>;
}) {
  const [period, setPeriod] = useState<Period>('today');
  const range = useMemo(() => periodRange(period, now), [period, now]);

  const inPeriod = useMemo(() => data.sessions.filter((session) => inRange(session.start, range)), [data.sessions, range]);
  const counts = useMemo(() => {
    const result: Record<DashSessionStatus, number> = { berlangsung: 0, belum: 0, selesai: 0 };
    for (const session of inPeriod) result[session.status] += 1;
    return result;
  }, [inPeriod]);
  const ongoing = useMemo(
    () =>
      data.sessions
        .filter((session) => session.status === 'berlangsung')
        .sort((a, b) => (a.start?.getTime() ?? 0) - (b.start?.getTime() ?? 0)),
    [data.sessions],
  );

  const paged = usePaged(ongoing, 94, `summary|${ongoing.length}`);
  const stats = useStats(paged.visible);

  return (
    <>
      <View style={styles.row}>
        <CountCard label={'Jumlah\nLaboratorium'} value={data.labCount} />
        <CountCard label={'Jumlah\nPraktikan'} value={data.praktikanCount} />
      </View>
      <View style={styles.rowEnd}>
        <PeriodFilter value={period} onChange={setPeriod} />
      </View>
      <Text style={styles.heading} accessibilityRole="header">
        Jumlah dan Status Sesi
      </Text>
      <View style={styles.statusRow}>
        <StatusCount label="Berlangsung" value={counts.berlangsung} />
        <StatusCount label="Belum Mulai" value={counts.belum} />
        <StatusCount label="Selesai" value={counts.selesai} />
      </View>

      <SectionHeader title="Sedang Berlangsung" page={paged.page} pageCount={paged.pageCount} onPage={paged.setPage} />
      <ListArea onLayout={paged.onAreaLayout}>
        {data.loading ? null : paged.visible.length === 0 ? (
          <EmptyCard text="Tidak ada sesi yang sedang berlangsung" />
        ) : (
          paged.visible.map((session) => {
            const stat = stats[session.id];
            return (
              <SessionCard
                key={session.id}
                onLayout={paged.itemLayout(session.id)}
                title={session.name}
                module={session.module}
                meta={
                  <>
                    <Meta icon="timeBold" fixed>
                      {timeRange(session)}
                    </Meta>
                    <Meta icon="locationBold">{session.location}</Meta>
                    <View style={styles.flex} />
                    <Text style={styles.presence}>
                      {stat ? `${stat.hadir}/${stat.total ?? '-'} hadir` : ''}
                    </Text>
                  </>
                }
              />
            );
          })
        )}
      </ListArea>
    </>
  );
}

// ==========================================
// JADWAL (FR-28, FR-30)
// ==========================================

function ScheduleTab({ data, now }: { data: AslabDashboardData; now: Date }) {
  const [period, setPeriod] = useState<Period>('week');
  const range = useMemo(() => periodRange(period, now), [period, now]);
  const sessions = useMemo(
    () =>
      data.sessions
        .filter((session) => inRange(session.start, range))
        .sort(
          (a, b) =>
            STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
            (a.start?.getTime() ?? 0) - (b.start?.getTime() ?? 0),
        ),
    [data.sessions, range],
  );
  const paged = usePaged(sessions, 94, `schedule|${period}|${sessions.length}`);

  return (
    <>
      <View style={styles.rowEnd}>
        <PeriodFilter value={period} onChange={setPeriod} />
      </View>
      <SectionHeader
        title={`Jadwal ${PERIOD_LABEL[period]}`}
        subtitle={range.rangeLabel}
        page={paged.page}
        pageCount={paged.pageCount}
        onPage={paged.setPage}
      />
      <ListArea onLayout={paged.onAreaLayout}>
        {data.loading ? null : paged.visible.length === 0 ? (
          <EmptyCard text="Tidak ada jadwal pada periode ini" />
        ) : (
          paged.visible.map((session) => (
            <SessionCard
              key={session.id}
              onLayout={paged.itemLayout(session.id)}
              title={session.name}
              module={session.module}
              chip={SESSION_CHIP[session.status]}
              meta={
                <>
                  <Meta icon="calendarBold" fixed>
                    {sessionLine(session)}
                  </Meta>
                  <Meta icon="locationBold">{session.location}</Meta>
                </>
              }
            />
          ))
        )}
      </ListArea>
    </>
  );
}

// ==========================================
// RIWAYAT: KEGIATAN & DENDA (FR-29, FR-30)
// ==========================================

function HistoryTab({
  data,
  now,
  useStats,
  useNames,
}: {
  data: AslabDashboardData;
  now: Date;
  useStats: (sessions: readonly { id: string; classId: string | null }[]) => Record<string, SessionStats>;
  useNames: (userIds: readonly string[]) => Record<string, string>;
}) {
  const [sub, setSub] = useState<HistoryTab>('activity');
  const [period, setPeriod] = useState<Period>('month');
  const range = useMemo(() => periodRange(period, now), [period, now]);

  return (
    <>
      <View style={styles.rowBetween}>
        <PillTabsBar<HistoryTab>
          compact
          options={[
            { key: 'activity', label: 'Kegiatan' },
            { key: 'fines', label: 'Denda' },
          ]}
          value={sub}
          onChange={setSub}
        />
        <PeriodFilter value={period} onChange={setPeriod} />
      </View>
      {sub === 'activity' ? (
        <ActivityList data={data} range={range} periodKey={period} useStats={useStats} />
      ) : (
        <FineList data={data} range={range} periodKey={period} useNames={useNames} />
      )}
    </>
  );
}

function ActivityList({
  data,
  range,
  periodKey,
  useStats,
}: {
  data: AslabDashboardData;
  range: ReturnType<typeof periodRange>;
  periodKey: Period;
  useStats: (sessions: readonly { id: string; classId: string | null }[]) => Record<string, SessionStats>;
}) {
  const finished = useMemo(
    () =>
      data.sessions
        .filter((session) => session.status === 'selesai' && inRange(session.start, range))
        .sort((a, b) => (b.start?.getTime() ?? 0) - (a.start?.getTime() ?? 0)),
    [data.sessions, range],
  );
  const paged = usePaged(finished, 131, `activity|${periodKey}|${finished.length}`);
  const stats = useStats(paged.visible);

  return (
    <>
      <SectionHeader
        title="Kegiatan Selesai"
        subtitle={range.rangeLabel}
        page={paged.page}
        pageCount={paged.pageCount}
        onPage={paged.setPage}
      />
      <ListArea onLayout={paged.onAreaLayout}>
        {data.loading ? null : paged.visible.length === 0 ? (
          <EmptyCard text="Belum ada kegiatan selesai pada periode ini" />
        ) : (
          paged.visible.map((session) => {
            const stat = stats[session.id];
            const absent =
              stat && stat.total !== null ? Math.max(stat.total - stat.hadir - stat.izin, 0) : '-';
            return (
              <SessionCard
                key={session.id}
                onLayout={paged.itemLayout(session.id)}
                title={session.name}
                module={session.module}
                meta={
                  <>
                    <Meta icon="calendarBold" fixed>
                    {sessionLine(session)}
                  </Meta>
                    <Meta icon="locationBold">{session.location}</Meta>
                  </>
                }
                footer={
                  <View style={styles.pillRow}>
                    <CountPill label="Hadir" value={stat?.hadir ?? 0} />
                    <CountPill label="Izin" value={stat?.izin ?? 0} />
                    <CountPill label="Terlambat" value={stat?.terlambat ?? 0} />
                    <CountPill label="Tidak Hadir" value={absent} />
                  </View>
                }
              />
            );
          })
        )}
      </ListArea>
    </>
  );
}

function FineList({
  data,
  range,
  periodKey,
  useNames,
}: {
  data: AslabDashboardData;
  range: ReturnType<typeof periodRange>;
  periodKey: Period;
  useNames: (userIds: readonly string[]) => Record<string, string>;
}) {
  const fines = useMemo(
    () =>
      data.fines
        .filter((fine) => inRange(fine.createdAt, range))
        .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0)),
    [data.fines, range],
  );
  const totals = useMemo(() => {
    let paid = 0;
    let unpaid = 0;
    for (const fine of fines) {
      if (fine.status === 'paid') paid += fine.amount;
      else if (fine.status !== 'waived') unpaid += fine.amount;
    }
    return { paid, unpaid, total: paid + unpaid };
  }, [fines]);
  const sessionsById = useMemo(
    () => Object.fromEntries(data.sessions.map((session) => [session.id, session])),
    [data.sessions],
  );

  const paged = usePaged<DashFine>(fines, 60, `fines|${periodKey}|${fines.length}`);
  const names = useNames(paged.visible.map((fine) => fine.userId));

  return (
    <>
      <FineTotalCard amount={rupiah(totals.total)} periodLabel={range.rangeLabel} />
      <View style={styles.row}>
        <FineSplitCard label="Terbayar" amount={rupiah(totals.paid)} color={C.green} />
        <FineSplitCard label="Belum Terbayar" amount={rupiah(totals.unpaid)} color={C.red} />
      </View>
      <SectionHeader title="Tagihan Terbaru" page={paged.page} pageCount={paged.pageCount} onPage={paged.setPage} />
      <ListArea onLayout={paged.onAreaLayout}>
        {paged.visible.length === 0 ? (
          <EmptyCard text="Belum ada tagihan denda pada periode ini" />
        ) : (
          paged.visible.map((fine) => {
            const session = fine.sessionId ? sessionsById[fine.sessionId] : undefined;
            return (
              <FineRow
                key={fine.id}
                onLayout={paged.itemLayout(fine.id)}
                name={names[fine.userId] ?? 'Praktikan'}
                chip={FINE_CHIP[fine.status]}
                date={sessionLine(session)}
                module={session?.module ?? session?.name ?? 'Sesi praktikum'}
              />
            );
          })
        )}
      </ListArea>
    </>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: PAGE_BG,
    flex: 1,
  },
  content: {
    flex: 1,
    gap: 10,
    paddingHorizontal: 26,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  rowEnd: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  rowBetween: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  statusRow: {
    flexDirection: 'row',
    gap: 6,
  },
  heading: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 20,
    letterSpacing: -0.5,
  },
  listArea: {
    flex: 1,
    gap: CARD_GAP,
    overflow: 'hidden',
  },
  flex: {
    flex: 1,
  },
  presence: {
    color: C.muted,
    fontFamily: FONT.medium,
    fontSize: 11,
  },
  pillRow: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 10,
  },
  errorText: {
    color: C.red,
    fontFamily: FONT.medium,
    fontSize: 11.5,
  },
});
