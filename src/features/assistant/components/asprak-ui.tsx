import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';

import { FigmaIcon, type FigmaIconName } from '@/components/common/FigmaIcon';
import { EMPTY_CARD, EMPTY_TEXT } from '@/components/common/empty-card';
import { BORDER_COLOR, CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { Pager } from '@/features/praktikan/components/attendance-history';
import { useFitCount } from '@/features/praktikan/hooks/use-fit-count';

/**
 * Bagian bersama halaman Asprak hasil redesign (Praktikum & Praktikan, Daftar Praktikan,
 * Sesi & Presensi, Detail Sesi): kartu orang, tombol aksi kotak, chip status, baris info,
 * dan daftar berhalaman tanpa gulir.
 */

export const ASPRAK_COLORS = {
  ink: '#000000',
  accent: '#F47321',
  green: '#34C759',
  yellow: '#FFCC00',
  red: '#FF383C',
  grey: '#C7C7CC',
  muted: '#8E8E93',
  white: '#FFFFFF',
};

const C = ASPRAK_COLORS;

/** Jarak tepi kiri/kanan halaman (desain 402pt). */
export const ASPRAK_H_PADDING = 26;

// ==========================================
// TOMBOL AKSI KOTAK
// ==========================================

/** Tombol kotak 42pt berwarna dengan ikon putih (lihat peserta, cek presensi, buka/tutup sesi). */
export function ActionSquare({
  icon,
  label,
  onPress,
  color = C.accent,
  disabled = false,
  size = 42,
  round = false,
}: {
  icon: FigmaIconName;
  label: string;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
  /** Sisi kotak; 34 setinggi tombol filter, 46 seukuran avatar kartu orang. */
  size?: number;
  /** Lingkaran, bukan kotak membulat. */
  round?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        { backgroundColor: color, height: size, width: size, borderRadius: round ? size / 2 : Math.round(size * 0.31) },
        (pressed || disabled) && styles.pressed,
      ]}
    >
      <FigmaIcon name={icon} size={Math.round(size * 0.52)} color={C.white} />
    </Pressable>
  );
}

// ==========================================
// CHIP STATUS
// ==========================================

export type ChipTone = 'accent' | 'green' | 'yellow' | 'red' | 'outline';

const CHIP_BG: Record<Exclude<ChipTone, 'outline'>, string> = {
  accent: C.accent,
  green: C.green,
  yellow: C.yellow,
  red: C.red,
};

export function StatusChip({ label, tone }: { label: string; tone: ChipTone }) {
  return (
    <View style={[styles.chip, tone === 'outline' ? styles.chipOutline : { backgroundColor: CHIP_BG[tone] }]}>
      <Text style={[styles.chipText, tone === 'outline' && styles.chipTextOutline]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

// ==========================================
// BARIS INFO KECIL (ikon + teks oranye)
// ==========================================

export function MetaItem({ icon, text, color = C.accent }: { icon: FigmaIconName; text: string; color?: string }) {
  return (
    <View style={styles.metaItem}>
      <FigmaIcon name={icon} size={13} color={color} />
      <Text style={[styles.metaText, { color }]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

// ==========================================
// KARTU ORANG (praktikan)
// ==========================================

/** Kapsul putih: avatar lingkaran putih bergaris abu-abu, nama, NIM, baris tambahan, dan isi kanan. */
export function PersonCard({
  name,
  nim,
  detail,
  right,
  rightInset = 10,
  onLayout,
}: {
  name: string;
  nim: string | null;
  /** Baris di bawah NIM (mis. jam presensi). */
  detail?: ReactNode;
  right?: ReactNode;
  /**
   * Jarak isi kanan ke tepi kanan kartu; samakan dengan jarak atas/bawahnya
   * (10 untuk tombol setinggi 34, 4 untuk tombol seukuran avatar 46).
   */
  rightInset?: number;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  return (
    <View style={[styles.person, right ? { paddingRight: rightInset } : null]} onLayout={onLayout} accessible accessibilityLabel={`${name}, NIM ${nim || 'belum tersedia'}`}>
      <View style={styles.personAvatar}>
        <FigmaIcon name="profile" size={22} color={C.grey} />
      </View>
      <View style={styles.personText}>
        <Text style={styles.personName} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.personNim} numberOfLines={1}>
          NIM: {nim || '-'}
        </Text>
        {detail}
      </View>
      {right ? <View style={styles.personRight}>{right}</View> : null}
    </View>
  );
}

// ==========================================
// DAFTAR BERHALAMAN
// ==========================================

/**
 * Daftar kartu yang memenuhi sisa tinggi layar tanpa gulir: jumlah kartu per halaman =
 * yang muat, sisanya lewat tombol halaman di bawah. Halaman kembali ke 1 saat `resetKey`
 * berubah (filter / data baru).
 */
export function PagedList<T>({
  items,
  keyOf,
  renderItem,
  estimatedHeight,
  gap = 6,
  min = 1,
  resetKey = '',
  empty,
  style,
}: {
  items: readonly T[];
  keyOf: (item: T) => string;
  renderItem: (item: T, onLayout: (event: LayoutChangeEvent) => void) => ReactNode;
  estimatedHeight: number;
  gap?: number;
  min?: number;
  resetKey?: string;
  /** Teks atau isi saat daftar kosong. */
  empty: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  // Halaman diingat bersama resetKey-nya; resetKey baru = kembali ke halaman 1.
  const [pageState, setPageState] = useState({ resetKey, page: 0 });
  const page = pageState.resetKey === resetKey ? pageState.page : 0;
  const setPage = (next: number) => setPageState({ resetKey, page: next });
  const key = `${resetKey}|${items.length}`;
  const { count: pageSize, onAreaLayout, itemLayout } = useFitCount(estimatedHeight, gap, {
    fallback: min,
    min,
    resetKey: key,
  });

  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = items.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  if (items.length === 0) {
    return (
      <View style={style}>
        {typeof empty === 'string' ? <EmptyNote text={empty} /> : empty}
      </View>
    );
  }

  return (
    <View style={[styles.paged, style]}>
      <View style={[styles.list, { gap }]} onLayout={onAreaLayout}>
        {visible.map((item) => {
          const id = keyOf(item);
          return <View key={id}>{renderItem(item, itemLayout(id))}</View>;
        })}
      </View>
      {/* Tombol halaman hanya muncul bila isi tidak muat satu halaman. Saat tidak muncul,
          daftar memakai ruangnya sehingga kapasitas dihitung dari tinggi penuh. */}
      {pageCount > 1 ? (
        <View style={styles.pagerSlot}>
          <Pager page={currentPage} pageCount={pageCount} onChange={setPage} />
        </View>
      ) : null}
    </View>
  );
}

/** Kartu kosong bergaris putus-putus. */
export function EmptyNote({ text }: { text: string }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  action: {
    alignItems: 'center',
    borderRadius: 13,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  pressed: {
    opacity: 0.6,
  },
  chip: {
    alignItems: 'center',
    borderRadius: 10,
    height: 18,
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  chipOutline: {
    backgroundColor: '#F2F2F7',
    borderColor: C.grey,
    borderWidth: 1,
  },
  chipText: {
    color: C.white,
    fontFamily: FONT.bold,
    fontSize: 7.5,
    letterSpacing: 0.2,
  },
  chipTextOutline: {
    color: C.muted,
  },
  metaItem: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: 5,
  },
  metaText: {
    flexShrink: 1,
    fontFamily: FONT.medium,
    fontSize: 11,
    letterSpacing: -0.15,
    lineHeight: 14,
  },
  person: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 28,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 14,
    minHeight: 54,
    padding: 4,
    paddingRight: 18,
  },
  personAvatar: {
    alignItems: 'center',
    backgroundColor: C.white,
    borderColor: C.grey,
    borderWidth: 1,
    borderRadius: 23,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  personText: {
    flex: 1,
  },
  personName: {
    color: C.ink,
    fontFamily: FONT.semibold,
    fontSize: 14,
    letterSpacing: -0.4,
    lineHeight: 18,
  },
  personNim: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 12,
    letterSpacing: -0.2,
    lineHeight: 15,
  },
  personRight: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  paged: {
    flex: 1,
  },
  list: {
    flex: 1,
    overflow: 'hidden',
  },
  pagerSlot: {
    height: 42,
    marginTop: 8,
  },
  empty: {
    ...EMPTY_CARD,
    height: 96,
  },
  emptyText: {
    ...EMPTY_TEXT,
  },
});
