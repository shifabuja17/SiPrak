import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FigmaIcon } from '@/components/common/FigmaIcon';
import { sheetStyles as S } from '@/components/common/sheet-styles';
import { FONT } from '@/constants/fonts';
import { useAuth } from '@/context/AuthContext';

const DANGER = '#E00000';


/**
 * Tombol "Keluar dari Akun" beserta modal konfirmasinya. Dipakai di profil
 * Praktikan dan Asisten supaya tampilannya sama.
 */
export default function LogoutAction({
  disabled = false,
  variant = 'pill',
}: {
  disabled?: boolean;
  /** `block`: tombol merah 40pt radius 14 sesuai frame Figma Profil Praktikan. */
  variant?: 'pill' | 'block';
}) {
  const { logout } = useAuth();
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState('');

  async function handleLogout() {
    try {
      setLoggingOut(true);
      setError('');
      await logout();
      setVisible(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal keluar dari akun.');
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        disabled={disabled || loggingOut}
        onPress={() => {
          setError('');
          setVisible(true);
        }}
        style={({ pressed }) => [
          styles.logoutButton,
          variant === 'block' && styles.logoutBlock,
          pressed && styles.pressed,
        ]}
      >
        <FigmaIcon name="logout" size={variant === 'block' ? 22 : 19} color="#FFFFFF" />
        <Text style={[styles.logoutButtonText, variant === 'block' && styles.logoutBlockText]}>
          Keluar dari Akun
        </Text>
      </Pressable>

      <Modal
        visible={visible}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => {
          if (!loggingOut) setVisible(false);
        }}
      >
        <View style={S.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            disabled={loggingOut}
            onPress={() => setVisible(false)}
            accessibilityLabel="Tutup"
          />
          <View style={[S.sheet, { paddingBottom: insets.bottom + 22 }]}>
            <View style={S.handle} />
            <Text style={S.title} accessibilityRole="header">
              Keluar dari akun?
            </Text>

            {error ? (
              <View style={S.errorBox}>
                <Text style={S.error}>{error}</Text>
              </View>
            ) : null}

            <View style={S.actions}>
              <Pressable
                accessibilityRole="button"
                disabled={loggingOut}
                onPress={() => setVisible(false)}
                style={({ pressed }) => [S.button, S.cancel, pressed && S.pressed]}
              >
                <Text style={S.cancelText}>Batal</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                disabled={loggingOut}
                onPress={handleLogout}
                style={({ pressed }) => [S.button, S.danger, (pressed || loggingOut) && S.pressed]}
              >
                {loggingOut ? <ActivityIndicator color="#FFFFFF" /> : <Text style={S.confirmText}>Keluar</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  logoutButton: {
    alignItems: 'center',
    backgroundColor: DANGER,
    borderRadius: 999,
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'center',
    minHeight: 50,
    paddingHorizontal: 15,
  },
  // Ukuran sama dengan tombol Masuk/Daftar: tinggi 48, radius 14, teks semibold 18.
  logoutBlock: {
    backgroundColor: '#FF383C',
    borderRadius: 14,
    gap: 8,
    height: 48,
    minHeight: 48,
  },
  logoutBlockText: {
    fontFamily: FONT.semibold,
    fontSize: 18,
    letterSpacing: -0.5,
  },
  logoutButtonText: {
    fontFamily: FONT.bold,
    color: '#FFFFFF',
    fontSize: 14,
  },
  pressed: {
    opacity: 0.65,
  },
});
