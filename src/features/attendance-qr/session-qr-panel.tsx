import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { EMPTY_CARD, EMPTY_TEXT } from '@/components/common/empty-card';
import { BORDER_COLOR, CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';

import { buildQrPayload, rotateSessionQr, subscribeSessionQr, type SessionQr } from './qr-token';

const C = {
  ink: '#000000',
  accent: '#F47321',
  muted: '#8E8E93',
  red: '#FF383C',
  white: '#FFFFFF',
};

function clockWIB(date: Date): string {
  return date.toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
  }).replace('.', ':');
}

/**
 * Panel QR Presensi untuk Asprak: menampilkan QR sesi selama sesi dibuka. Praktikan
 * memindai QR ini dari halaman Sesi & Presensi. "Perbarui QR" membuat token baru sehingga
 * QR lama (mis. yang sempat difoto dan dibagikan) tidak berlaku lagi.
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

  useEffect(() => {
    if (!isOpen || !sessionId) {
      setQr(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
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

  function confirmRegenerate() {
    Alert.alert(
      'Perbarui QR Presensi?',
      'QR lama tidak bisa dipakai lagi. Praktikan yang belum presensi harus memindai QR yang baru.',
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
      <View style={styles.card}>
        {loading ? (
          <ActivityIndicator size="large" color={C.accent} />
        ) : qr ? (
          <>
            <Text style={styles.hint}>Tunjukkan QR ini ke praktikan untuk presensi.</Text>
            <View style={styles.qrFrame} accessibilityLabel="QR presensi sesi">
              <QRCode value={buildQrPayload(sessionId, qr.token)} size={232} backgroundColor={C.white} color={C.ink} />
            </View>
            {qr.createdAt ? <Text style={styles.meta}>Dibuat pukul {clockWIB(qr.createdAt)} WIB</Text> : null}
          </>
        ) : (
          <>
            <Text style={styles.hint}>Sesi ini belum punya QR presensi.</Text>
            <Text style={styles.meta}>Sesi yang dibuka sebelum fitur QR aktif perlu dibuatkan QR sekali.</Text>
          </>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {!loading ? (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={qr ? confirmRegenerate : () => void regenerate()}
            style={({ pressed }) => [styles.button, qr && styles.buttonOutline, (pressed || busy) && styles.pressed]}
          >
            {busy ? (
              <ActivityIndicator color={qr ? C.accent : C.white} />
            ) : (
              <Text style={[styles.buttonText, qr && styles.buttonTextOutline]}>
                {qr ? 'Perbarui QR' : 'Buat QR Presensi'}
              </Text>
            )}
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 40,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  empty: {
    ...EMPTY_CARD,
    marginHorizontal: 20,
    marginTop: 16,
    minHeight: 81,
  },
  emptyText: {
    ...EMPTY_TEXT,
  },
  card: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 25,
    borderWidth: 1,
    gap: 14,
    minHeight: 200,
    justifyContent: 'center',
    padding: 20,
  },
  hint: {
    color: C.ink,
    fontFamily: FONT.semibold,
    fontSize: 15,
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  qrFrame: {
    backgroundColor: C.white,
    borderColor: BORDER_COLOR,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  meta: {
    color: C.muted,
    fontFamily: FONT.medium,
    fontSize: 12.5,
    textAlign: 'center',
  },
  error: {
    color: C.red,
    fontFamily: FONT.medium,
    fontSize: 12.5,
    textAlign: 'center',
  },
  button: {
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: C.accent,
    borderRadius: 14,
    height: 48,
    justifyContent: 'center',
  },
  buttonOutline: {
    backgroundColor: CARD_BG,
    borderColor: C.accent,
    borderWidth: 1,
  },
  buttonText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 17,
    letterSpacing: -0.5,
  },
  buttonTextOutline: {
    color: C.accent,
  },
  pressed: {
    opacity: 0.7,
  },
});
