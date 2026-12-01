import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';

import { DETAIL_COLORS as C } from '../session-detail-ui';
import { StatusSquare } from './location-check-card';

export type AttendanceResult =
  | { kind: 'processing' }
  | { kind: 'success' }
  | { kind: 'failed'; reason?: string | null };

/**
 * Modal hasil presensi (frame "BERHASIL PRESENSI" / "GAGAL PRESENSI"): kotak ikon, pesan,
 * dan tombol Lanjut (berhasil) atau Coba Lagi (gagal, langsung membuka kamera lagi).
 */
export default function AttendanceResultModal({
  result,
  onContinue,
  onRetry,
  onDismiss,
}: {
  result: AttendanceResult | null;
  onContinue: () => void;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  const color = result?.kind === 'success' ? C.green : result?.kind === 'failed' ? C.red : C.grey;

  return (
    <Modal
      visible={result !== null}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (result?.kind !== 'processing') onDismiss();
      }}
    >
      <View style={styles.backdrop}>
        <View style={[styles.card, { borderColor: color }]} accessibilityLiveRegion="assertive">
          {result?.kind === 'processing' ? (
            <>
              <ActivityIndicator size="large" color={C.accent} />
              <Text style={[styles.message, { color: C.accent }]}>Memproses presensi...</Text>
            </>
          ) : result?.kind === 'success' ? (
            <>
              <StatusSquare ok size={50} />
              <Text style={[styles.message, { color: C.green }]}>Berhasil melakukan presensi!</Text>
              <Pressable
                accessibilityRole="button"
                onPress={onContinue}
                style={({ pressed }) => [styles.button, { backgroundColor: C.green }, pressed && styles.pressed]}
              >
                <Text style={styles.buttonText}>Lanjut</Text>
              </Pressable>
            </>
          ) : result?.kind === 'failed' ? (
            <>
              <StatusSquare ok={false} size={50} />
              <Text style={[styles.message, { color: C.red }]}>Gagal melakukan presensi.{'\n'}Coba lagi.</Text>
              {result.reason ? <Text style={styles.reason}>{result.reason}</Text> : null}
              <Pressable
                accessibilityRole="button"
                onPress={onRetry}
                style={({ pressed }) => [styles.button, { backgroundColor: C.red }, pressed && styles.pressed]}
              >
                <Text style={styles.buttonText}>Coba Lagi</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 26,
  },
  // Kartu 350 x ~219, radius 30, garis tepi berwarna.
  card: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderRadius: 30,
    borderWidth: 1,
    gap: 14,
    maxWidth: 400,
    minHeight: 219,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 28,
    width: '100%',
  },
  message: {
    fontFamily: FONT.semibold,
    fontSize: 21,
    letterSpacing: -0.8,
    lineHeight: 25,
    textAlign: 'center',
  },
  reason: {
    color: '#8E8E93',
    fontFamily: FONT.medium,
    fontSize: 12.5,
    lineHeight: 17,
    marginTop: -6,
    textAlign: 'center',
  },
  button: {
    alignItems: 'center',
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    minWidth: 100,
    paddingHorizontal: 22,
  },
  buttonText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 15.5,
    letterSpacing: -0.4,
  },
  pressed: {
    opacity: 0.75,
  },
});
