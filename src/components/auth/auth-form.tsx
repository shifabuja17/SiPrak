import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FigmaIcon } from '@/components/common/FigmaIcon';
import { BORDER_COLOR } from '@/constants/colors';
import { FONT } from '@/constants/fonts';

/**
 * Komponen layar Masuk & Daftar sesuai frame Figma "LOGIN" dan "DAFTAR": latar biru
 * dengan dua kelompok lingkaran CIRCLES di pojok bawah, label putih, kolom input putih,
 * dan tombol oranye.
 */

const C = {
  sky: '#65D0F4',
  accent: '#F47321',
  white: '#FFFFFF',
  ink: '#000000',
  muted: '#8E8E93',
  red: '#FF383C',
};

/** Lebar layar desain (pt); ukuran lingkaran ikut lebar layar. */
const DESIGN_WIDTH = 402;
/** Jari-jari lingkaran terluar: kanan (pusat di pojok kanan bawah) & kiri (pojok kiri bawah). */
const RIGHT_RADIUS = 298;
const LEFT_RADIUS = 204;
/** Layar Daftar: lingkaran diturunkan supaya tombol Daftar tidak menumpuk di atasnya. */
const CIRCLES_DROP_LARGE = 120;

const CIRCLES_IMAGE = require('../../../assets/icons/figma/CIRCLES.png');
const LOGO_IMAGE = require('../../../assets/images/siprak-logo.png');

/** Dua kelompok lingkaran oranye di bawah layar, di belakang form. */
function BottomCircles({ drop = 0 }: { drop?: number }) {
  const { width } = useWindowDimensions();
  const scale = width / DESIGN_WIDTH;
  const right = RIGHT_RADIUS * scale;
  const left = LEFT_RADIUS * scale;
  // `drop`: geser lingkaran ke bawah (pt) supaya tidak berada di belakang tombol.
  const shift = drop * scale;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image
        source={CIRCLES_IMAGE}
        contentFit="contain"
        style={[styles.circles, { bottom: -left - shift, height: left * 2, left: -left, width: left * 2 }]}
      />
      <Image
        source={CIRCLES_IMAGE}
        contentFit="contain"
        style={[styles.circles, { bottom: -right - shift, height: right * 2, right: -right, width: right * 2 }]}
      />
    </View>
  );
}

/**
 * Kerangka layar Masuk/Daftar.
 * - `logo`: tampilkan logo SiPrak di atas judul (layar Masuk).
 * - `variant="large"`: judul besar tanpa logo, rata atas (layar Daftar).
 */
export function AuthShell({
  title,
  subtitle,
  children,
  logo = true,
  variant = 'default',
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  logo?: boolean;
  variant?: 'default' | 'large';
}) {
  const large = variant === 'large';

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" />
      <BottomCircles drop={large ? CIRCLES_DROP_LARGE : 0} />

      <SafeAreaView style={styles.flex}>
        <KeyboardAvoidingView behavior="padding" style={styles.flex}>
          <ScrollView
            contentContainerStyle={[styles.content, large ? styles.contentTop : styles.contentCenter]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {logo && !large ? (
              <Image
                source={LOGO_IMAGE}
                style={styles.logo}
                contentFit="contain"
                accessibilityRole="image"
                accessibilityLabel="Logo SiPrak"
              />
            ) : null}

            {large ? (
              <>
                {/* Daftar: judul, subjudul, form, dan tautan dipusatkan di tengah halaman. */}
                <View style={styles.centerBlock}>
                  <View style={styles.headingLarge}>
                    <Text style={styles.titleLarge} accessibilityRole="header">
                      {title}
                    </Text>
                    {subtitle ? <Text style={[styles.subtitle, styles.subtitleLarge]}>{subtitle}</Text> : null}
                  </View>
                  <View style={styles.form}>{children}</View>
                </View>
              </>
            ) : (
              <>
                <View style={styles.heading}>
                  <Text style={styles.title} accessibilityRole="header">
                    {title}
                  </Text>
                  {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
                </View>
                <View style={styles.form}>{children}</View>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

interface AuthFieldProps extends TextInputProps {
  label: string;
  /** Tanda bintang merah setelah label (kolom wajib). */
  required?: boolean;
  /** Kolom kata sandi dengan tombol tampilkan/sembunyikan. */
  password?: boolean;
}

export function AuthField({ label, required = false, password = false, style, ...inputProps }: AuthFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>
        {label}
        {required ? <Text style={styles.required}>*</Text> : null}
      </Text>
      <View style={styles.inputBox}>
        <TextInput
          placeholderTextColor={C.muted}
          style={[styles.input, style]}
          secureTextEntry={password && !visible}
          {...inputProps}
        />
        {password ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            hitSlop={10}
            onPress={() => setVisible((value) => !value)}
            style={({ pressed }) => [styles.eye, pressed && styles.pressed]}
          >
            <FigmaIcon name={visible ? 'show' : 'hide'} size={20} color={C.muted} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Pesan galat inline (validasi input, gagal login, dll). */
export function AuthError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <View style={styles.errorBox} accessibilityRole="alert">
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}


export function AuthButton({
  title,
  onPress,
  loading = false,
  disabled = false,
  variant = 'primary',
  icon,
  spaced = false,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
  /** `login`: ikon masuk di kiri judul. */
  icon?: 'login';
  /** Jarak lebih lega dari kolom terakhir (layar Daftar). */
  spaced?: boolean;
}) {
  const isPrimary = variant === 'primary';
  const inactive = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        spaced && styles.buttonSpaced,
        isPrimary ? styles.buttonPrimary : styles.buttonSecondary,
        inactive && styles.buttonInactive,
        pressed && !inactive && styles.pressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={isPrimary ? C.white : C.accent} />
      ) : (
        <>
          {icon === 'login' && isPrimary ? <FigmaIcon name="login" size={22} color={C.white} /> : null}
          <Text style={[styles.buttonText, !isPrimary && styles.buttonTextSecondary]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

/** Tautan teks, mis. "Belum punya akun? Daftar di sini". */
export function AuthLink({
  prompt,
  action,
  onPress,
}: {
  prompt: string;
  action: string;
  onPress: () => void;
}) {
  return (
    <View style={styles.linkRow}>
      <Text style={styles.linkPrompt}>{prompt} </Text>
      <Pressable accessibilityRole="link" onPress={onPress} hitSlop={8}>
        <Text style={styles.linkAction}>{action}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  root: {
    backgroundColor: C.sky,
    flex: 1,
  },
  circles: {
    position: 'absolute',
  },
  content: {
    flexGrow: 1,
    paddingBottom: 32,
    paddingHorizontal: 26,
  },
  // Masuk: blok form sedikit di atas tengah layar.
  contentCenter: {
    justifyContent: 'center',
    paddingBottom: 140,
  },
  // Daftar: judul besar di atas.
  contentTop: {
    paddingTop: 20,
  },
  logo: {
    alignSelf: 'center',
    height: 93,
    marginBottom: 12,
    width: 100,
  },
  heading: {
    alignItems: 'center',
    gap: 2,
    marginBottom: 14,
  },
  headingLarge: {
    alignItems: 'center',
    gap: 6,
  },
  centerBlock: {
    flex: 1,
    gap: 18,
    justifyContent: 'center',
    paddingVertical: 16,
  },
  title: {
    color: C.white,
    fontFamily: FONT.bold,
    fontSize: 22,
    letterSpacing: -1,
    lineHeight: 28,
    textAlign: 'center',
  },
  titleLarge: {
    color: C.white,
    fontFamily: FONT.bold,
    fontSize: 32,
    letterSpacing: -1.6,
    lineHeight: 40,
    textAlign: 'center',
  },
  subtitle: {
    color: C.white,
    fontFamily: FONT.medium,
    fontSize: 12.5,
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  subtitleLarge: {
    fontSize: 11.5,
    letterSpacing: -0.4,
  },
  form: {
    gap: 13,
  },
  field: {
    gap: 5,
  },
  label: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 14,
    letterSpacing: -0.4,
  },
  required: {
    color: C.red,
  },
  inputBox: {
    alignItems: 'center',
    backgroundColor: C.white,
    borderColor: BORDER_COLOR,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    height: 48,
  },
  input: {
    color: C.ink,
    flex: 1,
    fontFamily: FONT.regular,
    fontSize: 14.5,
    height: '100%',
    letterSpacing: -0.2,
    paddingHorizontal: 15,
  },
  eye: {
    paddingRight: 14,
  },
  errorBox: {
    backgroundColor: C.white,
    borderColor: C.red,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  errorText: {
    color: C.red,
    fontFamily: FONT.medium,
    fontSize: 12.5,
    lineHeight: 17,
  },
  button: {
    alignItems: 'center',
    borderRadius: 14,
    flexDirection: 'row',
    gap: 8,
    height: 48,
    justifyContent: 'center',
    marginTop: 3,
  },
  buttonSpaced: {
    marginTop: 13,
  },
  buttonPrimary: {
    backgroundColor: C.accent,
  },
  buttonSecondary: {
    backgroundColor: C.white,
  },
  buttonInactive: {
    opacity: 0.6,
  },
  buttonText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 18,
    letterSpacing: -0.5,
  },
  buttonTextSecondary: {
    color: C.accent,
  },
  linkRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  linkPrompt: {
    color: C.white,
    fontFamily: FONT.regular,
    fontSize: 14,
    letterSpacing: -0.3,
  },
  linkAction: {
    color: C.white,
    fontFamily: FONT.bold,
    fontSize: 14,
    letterSpacing: -0.3,
  },
  pressed: {
    opacity: 0.7,
  },
});
