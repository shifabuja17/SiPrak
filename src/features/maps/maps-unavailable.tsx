import { router, type Href } from 'expo-router';
import { StatusBar, StyleSheet, Text, View } from 'react-native';

import { useTabBarOverlap } from '@/components/app-tabs';
import { PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { useAuth } from '@/context/AuthContext';
import HistoryHeader from '@/features/praktikan/components/history-header';
import { PillButton } from '@/features/praktikan/ui/praktikan-ui';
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
          <PillButton
            label="Atur Lokasi Laboratorium"
            variant="outline"
            onPress={() => router.navigate('/aslab/laboratories' as Href)}
          />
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
});
