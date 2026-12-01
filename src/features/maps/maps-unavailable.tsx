import { router, type Href } from 'expo-router';
import { Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';

import { useTabBarOverlap } from '@/components/app-tabs';
import { CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { useAuth } from '@/context/AuthContext';
import HistoryHeader from '@/features/praktikan/components/history-header';
import { isAslabRole } from '@/types/user';
import { EMPTY_CARD, EMPTY_TEXT } from '@/components/common/empty-card';

/**
 * Pengganti tab Peta saat peta tidak bisa dimuat (web, atau build Android tanpa API key
 * Google Maps), sesuai frame Figma "PETA LABORATORIUM GAK TERSEDIA": header pola hexagon
 * dan kartu bergaris putus-putus di tengah. Aslab tetap bisa membuka pengaturan lokasi lab.
 */
export default function MapsUnavailable({ message }: { message: string }) {
  const { role } = useAuth();
  const tabBarOverlap = useTabBarOverlap();

  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <HistoryHeader title="Peta Laboratorium" art="hexagons" />
      <View style={[styles.body, { paddingBottom: tabBarOverlap + 16 }]}>
        <View style={styles.card} accessibilityRole="alert">
          <Text style={styles.message}>{message}</Text>
        </View>
        {isAslabRole(role) ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.navigate('/aslab/classes' as Href)}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <Text style={styles.buttonText}>Atur Lokasi Laboratorium</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    backgroundColor: PAGE_BG,
    flex: 1,
  },
  body: {
    flex: 1,
    gap: 12,
    justifyContent: 'center',
    paddingHorizontal: 26,
  },
  // 350 x 81, radius 20, garis putus-putus abu-abu
  card: {
    ...EMPTY_CARD,
    minHeight: 81,
    paddingHorizontal: 24,
    paddingVertical: 16,
  },
  message: {
    ...EMPTY_TEXT,
  },
  button: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: CARD_BG,
    borderColor: '#F47321',
    borderRadius: 17,
    borderWidth: 1,
    height: 34,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonText: {
    color: '#F47321',
    fontFamily: FONT.semibold,
    fontSize: 12.5,
  },
  pressed: {
    opacity: 0.7,
  },
});
