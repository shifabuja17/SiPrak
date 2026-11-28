import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { FigmaIcon, type FigmaIconName } from '@/components/common/FigmaIcon';
import { BORDER_COLOR, CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { BookIcon } from '@/features/praktikan/components/praktikan-home-icons';

/**
 * Komponen tampilan dashboard Aslab sesuai frame Figma "BERANDA ASLAB"
 * (Ringkasan, Jadwal, Riwayat Kegiatan, Riwayat Denda). Ukuran dari frame 402pt.
 */

export const C = {
  ink: '#000000',
  muted: '#8E8E93',
  accent: '#F47321',
  sky: '#65D0F4',
  green: '#34C759',
  yellow: '#FFCC00',
  red: '#FF383C',
  grey: '#C7C7CC',
  chipGrey: '#F2F2F7',
  white: '#FFFFFF',
};

const CIRCLES_IMAGE = require('../../../../assets/icons/figma/CIRCLES.png');
const FLOWERS_IMAGE = require('../../../../assets/icons/figma/FLOWERS.png');

// ==========================================
// SAPAAN
// ==========================================

export function Greeting({ name, date }: { name: string; date: string }) {
  return (
    <View style={styles.header}>
      <View style={styles.avatar} accessibilityElementsHidden importantForAccessibility="no">
        <FigmaIcon name="profile" size={24} color={C.muted} />
      </View>
      <View style={styles.greeting}>
        <Text style={styles.greetingTitle} numberOfLines={1}>
          Halo, {name}
        </Text>
        <Text style={styles.greetingDate}>{date}</Text>
      </View>
      <View style={styles.avatarSpacer} />
    </View>
  );
}

// ==========================================
// TAB PIL (utama & sub)
// ==========================================

export function PillTabsBar<T extends string>({
  options,
  value,
  onChange,
  compact = false,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
  compact?: boolean;
}) {
  return (
    <View style={[styles.tabs, compact && styles.tabsCompact]} accessibilityRole="tablist">
      {options.map((option) => {
        const active = option.key === value;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.key)}
            style={({ pressed }) => [
              styles.tab,
              compact && styles.tabCompact,
              active && styles.tabActive,
              pressed && !active && styles.pressed,
            ]}
          >
            <Text style={[styles.tabText, compact && styles.tabTextCompact, active && styles.tabTextActive]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ==========================================
// KARTU ANGKA & CHIP STATUS
// ==========================================

/** Kartu biru 170x60 dengan lingkaran CIRCLES: "Jumlah Laboratorium 3". */
export function CountCard({ label, value }: { label: string; value: number | null }) {
  return (
    <View style={styles.countCard} accessible accessibilityLabel={`${label.replace('\n', ' ')} ${value ?? '-'}`}>
      <Image source={CIRCLES_IMAGE} style={styles.countCircles} contentFit="contain" />
      <Text style={styles.countLabel}>{label}</Text>
      <Text style={styles.countValue}>{value ?? '-'}</Text>
    </View>
  );
}

/** Chip biru 115x30 dengan bunga FLOWERS: "Berlangsung 2". */
export function StatusCount({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.statusCount} accessible accessibilityLabel={`${label} ${value}`}>
      <Image source={FLOWERS_IMAGE} style={styles.statusFlower} contentFit="contain" />
      <Text style={styles.statusLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.statusValue}>{value}</Text>
    </View>
  );
}

// ==========================================
// JUDUL BAGIAN + HALAMAN
// ==========================================

export function SectionHeader({
  title,
  subtitle,
  page,
  pageCount,
  onPage,
}: {
  title: string;
  subtitle?: string;
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionText}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
      </View>
      <Pager page={page} pageCount={pageCount} onChange={onPage} />
    </View>
  );
}

export function Pager({
  page,
  pageCount,
  onChange,
}: {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
}) {
  const canPrev = page > 0;
  const canNext = page < pageCount - 1;
  return (
    <View style={styles.pager}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Halaman sebelumnya"
        accessibilityState={{ disabled: !canPrev }}
        disabled={!canPrev}
        onPress={() => onChange(page - 1)}
        style={({ pressed }) => [styles.pagerButton, canPrev ? styles.pagerActive : styles.pagerIdle, pressed && styles.pressed]}
      >
        <FigmaIcon name="arrowLeft2" size={17} color={canPrev ? C.white : C.grey} />
      </Pressable>
      <View style={[styles.pagerButton, styles.pagerIdle]} accessibilityLabel={`Halaman ${page + 1} dari ${pageCount}`}>
        <Text style={styles.pagerNumber}>{page + 1}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Halaman berikutnya"
        accessibilityState={{ disabled: !canNext }}
        disabled={!canNext}
        onPress={() => onChange(page + 1)}
        style={({ pressed }) => [styles.pagerButton, canNext ? styles.pagerActive : styles.pagerIdle, pressed && styles.pressed]}
      >
        <FigmaIcon name="arrowRight2" size={17} color={canNext ? C.white : C.grey} />
      </Pressable>
    </View>
  );
}

// ==========================================
// KARTU
// ==========================================

export interface ChipSpec {
  label: string;
  bg: string;
  fg: string;
  outline?: boolean;
}

export function StatusChip({ chip }: { chip: ChipSpec }) {
  return (
    <View style={[styles.chip, { backgroundColor: chip.bg }, chip.outline && styles.chipOutline]}>
      <Text style={[styles.chipText, { color: chip.fg }]}>{chip.label}</Text>
    </View>
  );
}

export function Meta({
  icon,
  children,
  fixed = false,
}: {
  icon: FigmaIconName | 'book';
  children: ReactNode;
  /** true = tidak ikut menyusut (mis. tanggal & jam), item lain yang dipendekkan. */
  fixed?: boolean;
}) {
  return (
    <View style={[styles.metaItem, fixed && styles.metaFixed]}>
      {icon === 'book' ? <BookIcon size={13} color={C.accent} /> : <FigmaIcon name={icon} size={13} color={C.accent} />}
      <Text style={styles.metaText} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

/** Kartu sesi (proporsi kartu Beranda/Riwayat): judul, modul, baris info, isi tambahan. */
export function SessionCard({
  title,
  module,
  chip,
  meta,
  footer,
  onLayout,
}: {
  title: string;
  module: string | null;
  chip?: ChipSpec;
  meta: ReactNode;
  footer?: ReactNode;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  return (
    <View style={styles.card} onLayout={onLayout}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {title}
        </Text>
        {chip ? <StatusChip chip={chip} /> : null}
      </View>
      {module ? (
        <Text style={styles.cardModule} numberOfLines={1}>
          {module}
        </Text>
      ) : null}
      <View style={styles.metaRow}>{meta}</View>
      {footer}
    </View>
  );
}

/** Pil rekap kehadiran 77x25: "Hadir   2". */
export function CountPill({ label, value }: { label: string; value: number | string }) {
  return (
    <View style={styles.countPill}>
      <Text style={styles.countPillLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.countPillValue}>{value}</Text>
    </View>
  );
}

export function EmptyCard({ text }: { text: string }) {
  return (
    <View style={styles.emptyCard}>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

// ==========================================
// DENDA
// ==========================================

/** Kartu biru 350x120 dengan bunga besar: total tagihan denda. */
export function FineTotalCard({ amount, periodLabel }: { amount: string; periodLabel: string }) {
  return (
    <View style={styles.fineTotal} accessible accessibilityLabel={`Total tagihan denda ${amount}, ${periodLabel}`}>
      <Image source={FLOWERS_IMAGE} style={styles.fineFlower} contentFit="contain" />
      <Text style={styles.finePeriod}>{periodLabel}</Text>
      <Text style={styles.fineTotalLabel}>Total Tagihan Denda</Text>
      <Text style={styles.fineTotalAmount} numberOfLines={1} adjustsFontSizeToFit>
        {amount}
      </Text>
    </View>
  );
}

export function FineSplitCard({ label, amount, color }: { label: string; amount: string; color: string }) {
  return (
    <View style={styles.fineSplit}>
      <Text style={[styles.fineSplitLabel, { color }]}>{label}</Text>
      <Text style={styles.fineSplitAmount} numberOfLines={1} adjustsFontSizeToFit>
        {amount}
      </Text>
    </View>
  );
}

export function FineRow({
  name,
  chip,
  date,
  module,
  onLayout,
}: {
  name: string;
  chip: ChipSpec;
  date: string;
  module: string;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  return (
    <View style={styles.fineRow} onLayout={onLayout}>
      <View style={styles.cardHeader}>
        <Text style={styles.fineName} numberOfLines={1}>
          {name}
        </Text>
        <StatusChip chip={chip} />
      </View>
      <View style={styles.metaRow}>
        <Meta icon="calendarBold" fixed>
          {date}
        </Meta>
        <Meta icon="book">{module}</Meta>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.7,
  },

  // Sapaan (avatar 50 di kiri, teks di tengah)
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 64,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 25,
    borderWidth: 1,
    height: 50,
    justifyContent: 'center',
    width: 50,
  },
  avatarSpacer: {
    width: 50,
  },
  greeting: {
    alignItems: 'center',
    flex: 1,
  },
  greetingTitle: {
    color: C.ink,
    fontFamily: FONT.semibold,
    fontSize: 15,
    lineHeight: 19,
  },
  greetingDate: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 15,
    lineHeight: 19,
  },

  // Tab pil: 350x40 (utama), 176x34 (sub)
  tabs: {
    backgroundColor: CARD_BG,
    borderColor: C.accent,
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: 'row',
    height: 40,
    padding: 2,
  },
  tabsCompact: {
    borderRadius: 17,
    height: 34,
    width: 176,
  },
  tab: {
    alignItems: 'center',
    borderRadius: 18,
    flex: 1,
    justifyContent: 'center',
  },
  tabCompact: {
    borderRadius: 15,
  },
  tabActive: {
    backgroundColor: C.accent,
  },
  tabText: {
    color: C.accent,
    fontFamily: FONT.semibold,
    fontSize: 15,
  },
  tabTextCompact: {
    fontSize: 12.5,
  },
  tabTextActive: {
    color: C.white,
  },

  // Kartu angka 170x60
  countCard: {
    backgroundColor: C.sky,
    borderRadius: 18,
    flex: 1,
    height: 60,
    justifyContent: 'center',
    overflow: 'hidden',
    paddingLeft: 16,
  },
  countCircles: {
    height: 150,
    position: 'absolute',
    right: -70,
    top: -10,
    width: 150,
  },
  countLabel: {
    color: C.white,
    fontFamily: FONT.bold,
    fontSize: 13,
    letterSpacing: -0.3,
    lineHeight: 14,
    width: 90,
  },
  countValue: {
    color: C.white,
    fontFamily: FONT.extrabold,
    fontSize: 38,
    letterSpacing: -1.5,
    position: 'absolute',
    right: 18,
  },

  // Chip status 115x30
  statusCount: {
    alignItems: 'center',
    backgroundColor: C.sky,
    borderRadius: 10,
    flex: 1,
    flexDirection: 'row',
    height: 30,
    overflow: 'hidden',
    paddingHorizontal: 10,
  },
  statusFlower: {
    height: 56,
    position: 'absolute',
    right: -10,
    top: -10,
    width: 56,
  },
  statusLabel: {
    color: C.white,
    flex: 1,
    fontFamily: FONT.semibold,
    fontSize: 11.5,
    letterSpacing: -0.2,
  },
  statusValue: {
    color: C.white,
    fontFamily: FONT.bold,
    fontSize: 15,
    marginRight: 4,
  },

  // Judul bagian + halaman
  section: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  sectionText: {
    flex: 1,
    gap: 2,
  },
  sectionTitle: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 20,
    letterSpacing: -0.5,
  },
  sectionSubtitle: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 15,
  },
  pager: {
    flexDirection: 'row',
    gap: 6,
  },
  pagerButton: {
    alignItems: 'center',
    borderRadius: 8,
    height: 30,
    justifyContent: 'center',
    width: 30,
  },
  pagerActive: {
    backgroundColor: C.accent,
  },
  pagerIdle: {
    backgroundColor: CARD_BG,
    borderColor: C.grey,
    borderWidth: 1,
  },
  pagerNumber: {
    color: C.ink,
    fontFamily: FONT.medium,
    fontSize: 14,
  },

  // Kartu sesi (lebar 350, tinggi 94 untuk satu baris info)
  card: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 18,
    borderWidth: 1,
    paddingBottom: 15,
    paddingHorizontal: 16,
    paddingTop: 15,
  },
  cardHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 8,
  },
  cardTitle: {
    color: C.ink,
    flex: 1,
    fontFamily: FONT.bold,
    fontSize: 14,
    letterSpacing: -0.3,
    lineHeight: 18,
  },
  cardModule: {
    color: C.accent,
    fontFamily: FONT.semibold,
    fontSize: 13,
    letterSpacing: -0.2,
    lineHeight: 17,
    marginTop: 2,
  },
  metaRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    marginTop: 9,
  },
  metaItem: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: 5,
  },
  metaFixed: {
    flexShrink: 0,
  },
  metaText: {
    color: C.accent,
    flexShrink: 1,
    fontFamily: FONT.medium,
    fontSize: 11,
    letterSpacing: -0.15,
    lineHeight: 15,
  },
  chip: {
    alignItems: 'center',
    borderRadius: 9,
    height: 18,
    justifyContent: 'center',
    marginRight: -3,
    marginTop: -1,
    paddingHorizontal: 10,
  },
  chipOutline: {
    borderColor: BORDER_COLOR,
    borderWidth: 1,
  },
  chipText: {
    fontFamily: FONT.bold,
    fontSize: 7.5,
    letterSpacing: 0.2,
  },
  countPill: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 12.5,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    height: 25,
    justifyContent: 'space-between',
    paddingHorizontal: 7,
  },
  countPillLabel: {
    color: C.ink,
    flexShrink: 1,
    fontFamily: FONT.medium,
    fontSize: 9,
    letterSpacing: -0.3,
  },
  countPillValue: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 12,
    marginLeft: 3,
  },
  emptyCard: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: C.grey,
    borderRadius: 20,
    borderStyle: 'dashed',
    borderWidth: 1,
    height: 94,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  emptyText: {
    color: C.muted,
    fontFamily: FONT.medium,
    fontSize: 13.5,
    letterSpacing: -0.2,
    textAlign: 'center',
  },

  // Denda: kartu total 350x120, kartu terbayar/belum 170x74, baris 350x54
  fineTotal: {
    backgroundColor: C.sky,
    borderRadius: 30,
    height: 120,
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: 26,
  },
  fineFlower: {
    height: 320,
    position: 'absolute',
    right: -110,
    top: -70,
    width: 320,
  },
  finePeriod: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 11.5,
    position: 'absolute',
    right: 20,
    top: 16,
  },
  fineTotalLabel: {
    color: C.white,
    fontFamily: FONT.bold,
    fontSize: 17,
    letterSpacing: -0.4,
  },
  fineTotalAmount: {
    color: C.white,
    fontFamily: FONT.extrabold,
    fontSize: 36,
    letterSpacing: -1.5,
    width: 200,
  },
  fineSplit: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 18,
    borderWidth: 1,
    flex: 1,
    height: 74,
    justifyContent: 'center',
    paddingHorizontal: 15,
  },
  fineSplitLabel: {
    fontFamily: FONT.semibold,
    fontSize: 14,
    letterSpacing: -0.3,
  },
  fineSplitAmount: {
    color: C.ink,
    fontFamily: FONT.extrabold,
    fontSize: 22,
    letterSpacing: -0.8,
  },
  fineRow: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  fineName: {
    color: C.ink,
    flex: 1,
    fontFamily: FONT.semibold,
    fontSize: 13.5,
    letterSpacing: -0.3,
  },
});
