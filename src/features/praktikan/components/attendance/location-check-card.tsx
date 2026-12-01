import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { FigmaIcon } from '@/components/common/FigmaIcon';
import { BORDER_COLOR, CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';

import { DETAIL_COLORS as C } from '../session-detail-ui';

/**
 * Kartu Cek Lokasi pada halaman Sesi & Presensi (frame "CEK LOKASI", "LOKASI TERDETECT",
 * "LOKASI TIDAK TERDETECT").
 */
export type LocationCheckState =
  | { kind: 'checking' }
  | { kind: 'inside'; latitude: number; longitude: number }
  | { kind: 'outside'; latitude: number; longitude: number; distanceText: string; radiusText: string }
  | { kind: 'error'; message: string };

export function formatCoords(latitude: number, longitude: number): string {
  return `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
}

/** Kapsul koordinat: pin oranye + "-7.048237, 110.440766". */
export function CoordsPill({ latitude, longitude }: { latitude: number; longitude: number }) {
  return (
    <View style={styles.coords}>
      <FigmaIcon name="locationBold" size={13} color={C.accent} />
      <Text style={styles.coordsText}>{formatCoords(latitude, longitude)}</Text>
    </View>
  );
}

/** Kotak status 20pt (hijau centang / merah silang). */
export function StatusSquare({ ok, size = 20 }: { ok: boolean; size?: number }) {
  const icon = Math.round(size * 0.55);
  return (
    <View
      style={[
        styles.square,
        { backgroundColor: ok ? C.green : C.red, borderRadius: size * 0.28, height: size, width: size },
      ]}
    >
      <Svg width={icon} height={icon} viewBox="0 0 24 24" fill="none">
        {ok ? (
          <Path d="M4.5 12.5L9.5 17.5L19.5 7" stroke={C.white} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <Path d="M6 6L18 18M18 6L6 18" stroke={C.white} strokeWidth={3.6} strokeLinecap="round" />
        )}
      </Svg>
    </View>
  );
}

export default function LocationCheckCard({
  state,
  onRetry,
}: {
  state: LocationCheckState;
  onRetry: () => void;
}) {
  if (state.kind === 'checking') {
    return (
      <View style={styles.card} accessibilityLiveRegion="polite">
        <FigmaIcon name="locationBold" size={24} color={C.accent} />
        <Text style={[styles.message, { color: C.accent }]}>Mengecek lokasi untuk presensi...</Text>
      </View>
    );
  }

  if (state.kind === 'inside') {
    return (
      <View style={[styles.card, { borderColor: C.green }]} accessibilityLiveRegion="polite">
        <StatusSquare ok />
        <Text style={[styles.message, { color: C.green }]}>Kamu berada dalam radius presensi!</Text>
        <CoordsPill latitude={state.latitude} longitude={state.longitude} />
      </View>
    );
  }

  const message =
    state.kind === 'outside'
      ? `Kamu berada ${state.distanceText} dari lab, di luar radius presensi ${state.radiusText}.`
      : state.message;

  return (
    <View style={[styles.card, { borderColor: C.red }]} accessibilityLiveRegion="polite">
      <StatusSquare ok={false} />
      <Text style={[styles.message, { color: C.red }]}>{message}</Text>
      {state.kind === 'outside' ? <CoordsPill latitude={state.latitude} longitude={state.longitude} /> : null}
      <Pressable
        accessibilityRole="button"
        onPress={onRetry}
        style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
      >
        <Text style={styles.retryText}>Coba Lagi</Text>
      </Pressable>
    </View>
  );
}


/** Tombol Ajukan Izin (garis oranye) dan Buka Kamera (oranye penuh / abu-abu nonaktif). */
export function AttendanceActions({
  showLeave,
  leaveLabel = 'Ajukan Izin',
  onLeave,
  showCamera,
  cameraEnabled,
  onCamera,
}: {
  showLeave: boolean;
  leaveLabel?: string;
  onLeave: () => void;
  showCamera: boolean;
  cameraEnabled: boolean;
  onCamera: () => void;
}) {
  if (!showLeave && !showCamera) return null;
  return (
    <View style={styles.actions}>
      {showLeave ? (
        <Pressable
          accessibilityRole="button"
          onPress={onLeave}
          style={({ pressed }) => [styles.action, styles.leaveAction, pressed && styles.pressed]}
        >
          <Text style={styles.leaveText}>{leaveLabel}</Text>
        </Pressable>
      ) : null}
      {showCamera ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !cameraEnabled }}
          accessibilityHint={cameraEnabled ? undefined : 'Aktif setelah lokasi kamu berada di dalam radius presensi'}
          disabled={!cameraEnabled}
          onPress={onCamera}
          style={({ pressed }) => [
            styles.action,
            cameraEnabled ? styles.cameraAction : styles.cameraDisabled,
            pressed && cameraEnabled && styles.pressed,
          ]}
        >
          <FigmaIcon name="cameraBold" size={22} color={cameraEnabled ? C.white : C.muted} />
          <Text style={[styles.cameraText, !cameraEnabled && styles.cameraTextDisabled]}>Buka Kamera</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Kartu 350 x 117, radius 25.
  card: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 25,
    borderWidth: 1,
    gap: 8,
    justifyContent: 'center',
    marginTop: 11,
    minHeight: 117,
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  message: {
    fontFamily: FONT.medium,
    fontSize: 15,
    letterSpacing: -0.5,
    lineHeight: 19,
    textAlign: 'center',
  },
  coords: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: C.grey,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    minHeight: 22,
    paddingHorizontal: 12,
  },
  coordsText: {
    color: C.accent,
    fontFamily: FONT.regular,
    fontSize: 11.5,
    letterSpacing: -0.2,
  },
  square: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  retry: {
    alignItems: 'center',
    backgroundColor: C.red,
    borderRadius: 999,
    height: 26,
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  retryText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 12.5,
    letterSpacing: -0.3,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 11,
  },
  action: {
    alignItems: 'center',
    borderRadius: 14,
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    height: 48,
    justifyContent: 'center',
  },
  leaveAction: {
    backgroundColor: CARD_BG,
    borderColor: C.accent,
    borderWidth: 1,
  },
  leaveText: {
    color: C.accent,
    fontFamily: FONT.semibold,
    fontSize: 18,
    letterSpacing: -0.5,
  },
  cameraAction: {
    backgroundColor: C.accent,
  },
  cameraDisabled: {
    backgroundColor: C.disabledBg,
    borderColor: C.grey,
    borderWidth: 1,
  },
  cameraText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 18,
    letterSpacing: -0.5,
  },
  cameraTextDisabled: {
    color: C.muted,
  },
  pressed: {
    opacity: 0.75,
  },
});
