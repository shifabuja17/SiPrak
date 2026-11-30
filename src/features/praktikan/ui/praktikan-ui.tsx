import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';

/**
 * Sisa token & komponen UI lama yang masih dipakai: palet `UI`, ruang bawah tab,
 * dan baris info `MetaLine`. Halaman baru memakai komponen di asprak-ui / sheet-styles.
 */

export const UI = {
  /** Latar halaman. */
  page: PAGE_BG,
  /** Latar kartu & wadah di atas halaman. */
  card: CARD_BG,
  ink: '#111014',
  /** Teks di atas oranye atau hitam. */
  onColor: '#FFFFFF',
  /** Teks sekunder di atas oranye atau hitam. */
  onColorMuted: 'rgba(255,255,255,0.82)',
  muted: '#5F5F66',
  line: '#E4E4E7',
  soft: '#F4F4F5',
  /** Garis kartu netral (kartu berlatar putih). */
  border: BORDER_COLOR,
  danger: '#E00000',
  accent: '#F47321',
  radiusCard: 26,
  padding: 20,
};

/**
 * Ruang kosong di bawah konten halaman tab supaya item terakhir bisa digulir ke atas
 * navbar melayang (tinggi pill 72 + jarak bawah + napas).
 */
export const TAB_BAR_SPACE = 120;

export type MetaIcon = 'date' | 'time' | 'place';

function MetaIconSvg({ name, color }: { name: MetaIcon; color: string }) {
  const stroke = {
    stroke: color,
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
      {name === 'date' ? (
        <>
          <Rect x={3.5} y={5} width={17} height={15.5} rx={2.5} {...stroke} />
          <Path d="M3.5 10h17M8 3v4M16 3v4" {...stroke} />
        </>
      ) : null}
      {name === 'time' ? (
        <>
          <Circle cx={12} cy={12} r={8.5} {...stroke} />
          <Path d="M12 7.5V12l3 2" {...stroke} />
        </>
      ) : null}
      {name === 'place' ? (
        <>
          <Path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" {...stroke} />
          <Circle cx={12} cy={10} r={2.4} {...stroke} />
        </>
      ) : null}
    </Svg>
  );
}

/**
 * Satu baris info sesi dengan ikon di kiri: `date` (kalender) untuk hari & tanggal,
 * `time` (jam) untuk waktu, `place` (pin) untuk lokasi lab. Ikon putih karena kartu
 * sesi berwarna oranye; ganti lewat `color` bila dipakai di latar terang.
 */
export function MetaLine({
  icon,
  children,
  textStyle,
  color = UI.onColor,
  numberOfLines,
}: {
  icon: MetaIcon;
  children: ReactNode;
  textStyle?: StyleProp<TextStyle>;
  color?: string;
  numberOfLines?: number;
}) {
  return (
    <View style={styles.metaLine}>
      <View style={styles.metaIcon} accessibilityElementsHidden importantForAccessibility="no">
        <MetaIconSvg name={icon} color={color} />
      </View>
      <Text style={[textStyle, styles.metaText]} numberOfLines={numberOfLines}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  metaLine: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
  },
  metaIcon: {
    opacity: 0.95,
  },
  metaText: {
    flexShrink: 1,
  },
});
