import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FigmaIcon } from '@/components/common/FigmaIcon';
import { FONT } from '@/constants/fonts';

/**
 * Header biru dengan judul putih dan artwork oranye dari Figma (ekspor 3x):
 * - `flowers`  : FLOWERS.png  (Riwayat Kehadiran)
 * - `hexagons` : HEXAGONS.png (Peta Laboratorium)
 * - `rectangles`: RECTANGLES.png (Pengajuan Izin)
 * - `circles`   : CIRCLES.png (Sesi & Presensi)
 * Tinggi 140pt dengan sudut bawah membulat; status bar yang lebih tinggi dari desain
 * (62pt) mendorong isinya ke bawah.
 */

const SKY = '#65D0F4';

/** Tinggi header & tinggi status bar pada desain (iPhone). */
export const ART_HEADER_HEIGHT = 140;
const DESIGN_STATUS_BAR = 62;

const FLOWERS_IMAGE = require('../../../../assets/icons/figma/FLOWERS.png');
const HEXAGONS_IMAGE = require('../../../../assets/icons/figma/HEXAGONS.png');
const RECTANGLES_IMAGE = require('../../../../assets/icons/figma/RECTANGLES.png');
const CIRCLES_IMAGE = require('../../../../assets/icons/figma/CIRCLES.png');
const THREE_CIRCLES_IMAGE = require('../../../../assets/icons/figma/3 CIRCLES.png');

/** Rasio HEXAGONS.png (2175 x 580). */
const HEXAGONS_RATIO = 580 / 2175;

export type HeaderArt = 'flowers' | 'hexagons' | 'rectangles' | 'circles' | 'threeCircles';

/** Tinggi header sebenarnya di perangkat (desain + selisih status bar). */
export function useArtHeaderHeight(): number {
  const insets = useSafeAreaInsets();
  return ART_HEADER_HEIGHT + Math.max(0, insets.top - DESIGN_STATUS_BAR);
}

function artFrame(art: HeaderArt, width: number, shift: number) {
  if (art === 'threeCircles') {
    // Tiga lingkaran selebar layar (rasio 2:1), pusatnya tepat di tepi bawah header.
    const height = width / 2;
    return { image: THREE_CIRCLES_IMAGE, left: 0, top: ART_HEADER_HEIGHT + shift - height / 2, width, height };
  }
  if (art === 'circles') {
    // Lingkaran selebar layar, pusatnya 148pt dari atas (sedikit di bawah tepi header).
    const size = width * 1.015;
    return { image: CIRCLES_IMAGE, left: (width - size) / 2, top: 148 + shift - size / 2, width: size, height: size };
  }
  if (art === 'rectangles') {
    // Tumpukan kotak selebar 300pt (dari 402) di tengah, sedikit terpotong di atas (diukur dari desain).
    const size = width * (300 / 402);
    return { image: RECTANGLES_IMAGE, left: (width - size) / 2, top: shift - size * (10 / 300), width: size, height: size };
  }
  if (art === 'hexagons') {
    // Pola sarang lebah 1,32x lebar layar, baris teratas 35pt dari atas (diukur dari desain).
    const w = width * 1.32;
    return { image: HEXAGONS_IMAGE, left: (width - w) / 2, top: 35 + shift, width: w, height: w * HEXAGONS_RATIO };
  }
  // Bunga sedikit lebih lebar dari layar, pusatnya 136pt dari atas.
  const size = width * 1.0125;
  return { image: FLOWERS_IMAGE, left: (width - size) / 2, top: 136 + shift - size / 2, width: size, height: size };
}

export default function HistoryHeader({
  title,
  art = 'flowers',
  onBack,
}: {
  title: string;
  art?: HeaderArt;
  /** Tampilkan tombol kembali (chevron putih) di kiri judul. */
  onBack?: () => void;
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const shift = Math.max(0, insets.top - DESIGN_STATUS_BAR);
  const frame = artFrame(art, width, shift);

  return (
    <View style={[styles.header, { height: ART_HEADER_HEIGHT + shift }]}>
      <Image
        source={frame.image}
        contentFit="contain"
        style={[styles.art, { height: frame.height, left: frame.left, top: frame.top, width: frame.width }]}
      />
      <Text style={[styles.title, { top: 82 + shift }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} accessibilityRole="header">
        {title}
      </Text>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Kembali"
          hitSlop={12}
          onPress={onBack}
          style={({ pressed }) => [styles.back, { top: 85 + shift }, pressed && styles.pressed]}
        >
          <FigmaIcon name="arrowLeft2" size={32} color="#FFFFFF" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: SKY,
    borderBottomLeftRadius: 47,
    borderBottomRightRadius: 47,
    overflow: 'hidden',
  },
  art: {
    position: 'absolute',
  },
  back: {
    left: 19,
    position: 'absolute',
  },
  pressed: {
    opacity: 0.6,
  },
  title: {
    color: '#FFFFFF',
    fontFamily: FONT.bold,
    fontSize: 32,
    left: 0,
    paddingHorizontal: 52,
    letterSpacing: -1.6,
    lineHeight: 40,
    position: 'absolute',
    right: 0,
    textAlign: 'center',
  },
});
