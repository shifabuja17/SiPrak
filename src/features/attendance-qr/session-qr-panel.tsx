import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { FigmaIcon } from '@/components/common/FigmaIcon';
import { EMPTY_CARD, EMPTY_TEXT } from '@/components/common/empty-card';
import { BORDER_COLOR, CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';

import {
  buildQrPayload,
  isQrExpired,
  QR_TTL_MINUTES,
  rotateSessionQr,
  subscribeSessionQr,
  type SessionQr,
} from './qr-token';

const C = {
  ink: '#000000',
  accent: '#F47321',
  muted: '#8E8E93',
  red: '#FF383C',
  white: '#FFFFFF',
};

/** "9 menit 05 detik" */
function remainingLabel(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes} menit ${seconds} detik` : `${seconds} detik`;
}

/** Jam sekarang, diperbarui tiap detik selama `active`. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

/**
 * Tab QR Presensi di Detail Sesi (Figma "DETAIL SESI - QR PRESENSI"). QR hanya berlaku
 * {@link QR_TTL_MINUTES} menit sejak dibuat; hitung mundur tampil di bawahnya dan
 * "Perbarui QR" membuat token baru (QR lama langsung tidak berlaku).
 */
export default function SessionQrPanel({
  sessionId,
  status,
}: {
  sessionId: string;
  status: 'dijadwalkan' | 'dibuka' | 'ditutup' | string;
}) {
  const isOpen = status === 'dibuka';
  const [qr, setQr] = useState<SessionQr | null>(null);
  const [loading, setLoading] = useState(isOpen);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const now = useNow(isOpen && Boolean(qr?.expiresAt));

  // Status sesi tidak berubah selama panel tampil (Detail Sesi memasang ulang panel lewat
  // `key` saat status berganti), jadi state awal sudah benar.
  useEffect(() => {
    if (!isOpen || !sessionId) return;
    return subscribeSessionQr(
      sessionId,
      (next) => {
        setQr(next);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      },
    );
  }, [isOpen, sessionId]);

  const expired = qr ? isQrExpired(qr.expiresAt, now) : false;

  async function regenerate() {
    setBusy(true);
    setError(null);
    try {
      await rotateSessionQr(sessionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat QR presensi.');
    } finally {
      setBusy(false);
    }
  }

  function onRefresh() {
    // QR yang masih berlaku diganti hanya setelah konfirmasi; yang kedaluwarsa langsung.
    if (!qr || expired) {
      void regenerate();
      return;
    }
    Alert.alert(
      'Perbarui QR Presensi?',
      'QR lama tidak bisa dipakai lagi.',
      [
        { text: 'Batal', style: 'cancel' },
        { text: 'Perbarui', onPress: () => void regenerate() },
      ],
    );
  }

  if (!isOpen) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>
          {status === 'ditutup'
            ? 'Sesi sudah ditutup. QR presensi tidak berlaku lagi.'
            : 'QR presensi muncul setelah sesi dibuka.'}
        </Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.card} accessibilityLabel={expired ? 'QR presensi kedaluwarsa' : 'QR presensi sesi'}>
        {loading ? (
          <ActivityIndicator size="large" color={C.accent} />
        ) : qr ? (
          <View style={expired && styles.expiredQr}>
            <QRCode
              value={buildQrPayload(sessionId, qr.token, qr.expiresAt)}
              size={196}
              backgroundColor={C.white}
              color={C.ink}
            />
          </View>
        ) : (
          <Text style={styles.cardText}>Sesi ini belum punya QR presensi.</Text>
        )}
      </View>

      {!loading ? (
        <Text style={styles.countdown} accessibilityLiveRegion="polite">
          {!qr
            ? `QR berlaku ${QR_TTL_MINUTES} menit setelah dibuat.`
            : expired
              ? 'QR sudah kedaluwarsa. Perbarui QR agar praktikan bisa presensi.'
              : qr.expiresAt
                ? `Expired dalam: ${remainingLabel(qr.expiresAt.getTime() - now)}`
                : `Berlaku ${QR_TTL_MINUTES} menit`}
        </Text>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {!loading ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={qr ? 'Perbarui QR' : 'Buat QR Presensi'}
          disabled={busy}
          onPress={onRefresh}
          style={({ pressed }) => [styles.button, (pressed || busy) && styles.pressed]}
        >
          {busy ? (
            <ActivityIndicator color={C.white} />
          ) : (
            <>
              <FigmaIcon name="retry" size={20} color={C.white} />
              <Text style={styles.buttonText}>{qr ? 'Perbarui QR' : 'Buat QR'}</Text>
            </>
          )}
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    alignItems: 'center',
    paddingBottom: 40,
    paddingHorizontal: 26,
    paddingTop: 16,
  },
  empty: {
    ...EMPTY_CARD,
    marginHorizontal: 26,
    marginTop: 16,
    minHeight: 81,
  },
  emptyText: {
    ...EMPTY_TEXT,
  },
  // Kartu QR 248pt, radius 42 (desain).
  card: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 42,
    borderWidth: 1,
    height: 248,
    justifyContent: 'center',
    width: 248,
  },
  expiredQr: {
    opacity: 0.15,
  },
  cardText: {
    color: C.muted,
    fontFamily: FONT.medium,
    fontSize: 13,
    paddingHorizontal: 24,
    textAlign: 'center',
  },
  countdown: {
    color: C.red,
    fontFamily: FONT.medium,
    fontSize: 13,
    letterSpacing: -0.3,
    marginTop: 14,
    textAlign: 'center',
  },
  error: {
    color: C.red,
    fontFamily: FONT.medium,
    fontSize: 12.5,
    marginTop: 6,
    textAlign: 'center',
  },
  button: {
    alignItems: 'center',
    backgroundColor: C.accent,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 8,
    height: 40,
    justifyContent: 'center',
    marginTop: 14,
    minWidth: 150,
    paddingHorizontal: 22,
  },
  buttonText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 16,
    letterSpacing: -0.5,
  },
  pressed: {
    opacity: 0.7,
  },
});
