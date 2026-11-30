import { CameraView, type BarcodeScanningResult } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { FigmaIcon } from '@/components/common/FigmaIcon';
import { BORDER_COLOR, CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';

import { DETAIL_COLORS as C } from '../session-detail-ui';
import { CoordsPill } from './location-check-card';

/** Langkah zoom tombol -/+ (CameraView.zoom bernilai 0 s.d. 1). */
const ZOOM_STEP = 0.1;

/**
 * Modal Scan QR (frame "SESI & PRESENSI - SCAN QR"): kamera belakang yang hanya membaca
 * QR, kapsul koordinat di atas pratinjau, tombol kembali, dan pengatur zoom.
 * `onScanned` dipanggil sekali per pembukaan modal.
 */
export default function QrScannerModal({
  visible,
  coords,
  onClose,
  onScanned,
}: {
  visible: boolean;
  coords: { latitude: number; longitude: number } | null;
  onClose: () => void;
  onScanned: (data: string) => void;
}) {
  const [zoom, setZoom] = useState(0);
  const handledRef = useRef(false);

  useEffect(() => {
    if (visible) {
      handledRef.current = false;
      setZoom(0);
    }
  }, [visible]);

  function handleBarcode(result: BarcodeScanningResult) {
    if (handledRef.current || !result.data) return;
    handledRef.current = true;
    onScanned(result.data);
  }

  const changeZoom = (delta: number) =>
    setZoom((value) => Math.min(1, Math.max(0, Math.round((value + delta) * 10) / 10)));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.hint}>Silakan scan QR yang diberikan oleh asisten praktikum.</Text>

          <View style={styles.cameraBox}>
            {/* Pratinjau kamera hanya dirender saat modal tampil (satu kamera aktif). */}
            {visible ? (
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                zoom={zoom}
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={handleBarcode}
              />
            ) : null}
            {coords ? (
              <View style={styles.coordsWrap} pointerEvents="none">
                <CoordsPill latitude={coords.latitude} longitude={coords.longitude} />
              </View>
            ) : null}
          </View>

          <View style={styles.controls}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tutup kamera"
              onPress={onClose}
              style={({ pressed }) => [styles.round, styles.back, pressed && styles.pressed]}
            >
              <FigmaIcon name="arrowLeft2" size={24} color={C.accent} />
            </Pressable>

            <View style={styles.zoomGroup}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Perkecil zoom"
                disabled={zoom <= 0}
                onPress={() => changeZoom(-ZOOM_STEP)}
                style={({ pressed }) => [styles.round, zoom <= 0 && styles.disabled, pressed && styles.pressed]}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                  <Path d="M5 12H19" stroke={C.accent} strokeWidth={2} strokeLinecap="round" />
                </Svg>
              </Pressable>
              <View style={styles.zoomValue} accessibilityLabel={`Zoom ${Math.round(zoom * 100)} persen`}>
                <Text style={styles.zoomText}>{Math.round(zoom * 100)}%</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Perbesar zoom"
                disabled={zoom >= 1}
                onPress={() => changeZoom(ZOOM_STEP)}
                style={({ pressed }) => [styles.round, zoom >= 1 && styles.disabled, pressed && styles.pressed]}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                  <Path d="M5 12H19M12 5V19" stroke={C.accent} strokeWidth={2} strokeLinecap="round" />
                </Svg>
              </Pressable>
            </View>
          </View>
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
  // Kartu 350 lebar, radius 30; pratinjau kamera 320 x 367, radius 25.
  card: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 30,
    borderWidth: 1,
    maxWidth: 400,
    paddingBottom: 14,
    paddingHorizontal: 14,
    paddingTop: 16,
    width: '100%',
  },
  hint: {
    color: C.muted,
    fontFamily: FONT.medium,
    fontSize: 12.5,
    letterSpacing: -0.3,
    marginBottom: 14,
    textAlign: 'center',
  },
  cameraBox: {
    aspectRatio: 320 / 367,
    backgroundColor: '#1C1C1E',
    borderRadius: 25,
    overflow: 'hidden',
    width: '100%',
  },
  coordsWrap: {
    alignItems: 'center',
    bottom: 14,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  controls: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 40,
    justifyContent: 'center',
    marginTop: 12,
  },
  back: {
    left: 0,
    position: 'absolute',
  },
  zoomGroup: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  round: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: C.accent,
    borderRadius: 20,
    borderWidth: 1,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  zoomValue: {
    alignItems: 'center',
    borderColor: C.grey,
    borderRadius: 999,
    borderWidth: 1,
    height: 22,
    justifyContent: 'center',
    minWidth: 40,
    paddingHorizontal: 6,
  },
  zoomText: {
    color: C.ink,
    fontFamily: FONT.regular,
    fontSize: 11.5,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.7,
  },
});
