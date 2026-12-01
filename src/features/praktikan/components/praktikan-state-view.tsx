import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EMPTY_CARD, EMPTY_TEXT, EMPTY_TITLE } from '@/components/common/empty-card';
import LogoutAction from '@/components/common/logout-action';
import { CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { useAuth } from '@/context/AuthContext';

import HistoryHeader from './history-header';

/**
 * Tampilan status bersama (memuat, kosong, gangguan, banner gangguan, dan layar gagal memuat
 * profil) dengan gaya SiPrak: kartu putih, aksen oranye, gangguan bergaris merah.
 */

const C = {
  ink: '#000000',
  accent: '#F47321',
  red: '#FF383C',
  muted: '#8E8E93',
  white: '#FFFFFF',
};

export interface PraktikanLoadingStateProps {
  title?: string;
  message?: string;
  fullScreen?: boolean;
}

export interface PraktikanEmptyStateProps {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  actionDisabled?: boolean;
}

export interface PraktikanErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  retryDisabled?: boolean;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  secondaryDisabled?: boolean;
}

export interface PraktikanInlineErrorBannerProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  retryDisabled?: boolean;
  onDismiss?: () => void;
  dismissLabel?: string;
}

export interface PraktikanProfileErrorScreenProps {
  /** Judul header halaman tempat layar ini tampil. */
  title?: string;
}

function ActionButton({
  label,
  onPress,
  disabled = false,
  buttonStyle,
  textStyle,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  buttonStyle: StyleProp<ViewStyle>;
  textStyle: StyleProp<TextStyle>;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [buttonStyle, disabled && styles.disabled, pressed && !disabled && styles.pressed]}
    >
      <Text style={textStyle}>{label}</Text>
    </Pressable>
  );
}

/** Status memuat (FR-22), layar penuh atau kartu. */
export function PraktikanLoadingState({ title, message = 'Memuat data...', fullScreen = false }: PraktikanLoadingStateProps) {
  const combinedLabel = title ? `${title}. ${message}` : message;

  if (fullScreen) {
    return (
      <View style={[styles.page, styles.center]}>
        <StatusBar barStyle="dark-content" />
        <View accessible accessibilityLabel={combinedLabel} accessibilityLiveRegion="polite" accessibilityRole="progressbar" style={styles.center}>
          <ActivityIndicator size="large" color={C.accent} />
          {title ? <Text style={styles.loadingTitle}>{title}</Text> : null}
          <Text style={styles.loadingText}>{message}</Text>
        </View>
      </View>
    );
  }

  return (
    <View accessible accessibilityLabel={combinedLabel} accessibilityLiveRegion="polite" accessibilityRole="progressbar" style={styles.emptyCard}>
      <ActivityIndicator size="small" color={C.accent} />
      {title ? <Text style={styles.emptyTitle}>{title}</Text> : null}
      <Text style={styles.emptyText}>{message}</Text>
    </View>
  );
}

/** Kartu daftar kosong (FR-22) dengan aksi opsional. */
export function PraktikanEmptyState({ title, message, actionLabel, onAction, actionDisabled = false }: PraktikanEmptyStateProps) {
  return (
    <View accessibilityLabel={`${title}. ${message}`} accessibilityLiveRegion="polite" style={styles.emptyCard}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{message}</Text>
      {actionLabel && onAction ? (
        <ActionButton
          buttonStyle={styles.primaryButton}
          disabled={actionDisabled}
          label={actionLabel}
          onPress={onAction}
          textStyle={styles.primaryButtonText}
        />
      ) : null}
    </View>
  );
}

/** Kartu gangguan (FR-22) dengan tombol ulangi dan aksi sekunder opsional. */
export function PraktikanErrorState({
  title = 'Terjadi Gangguan',
  message,
  onRetry,
  retryLabel = 'Coba Lagi',
  retryDisabled = false,
  secondaryActionLabel,
  onSecondaryAction,
  secondaryDisabled = false,
}: PraktikanErrorStateProps) {
  const hasActions = Boolean(onRetry || (secondaryActionLabel && onSecondaryAction));
  return (
    <View accessibilityLabel={`${title}. ${message}`} accessibilityLiveRegion="polite" style={styles.errorCard}>
      <Text style={styles.errorTitle}>{title}</Text>
      <Text style={styles.errorText}>{message}</Text>
      {hasActions ? (
        <View style={styles.actionsRow}>
          {onRetry ? (
            <ActionButton
              buttonStyle={styles.primaryButton}
              disabled={retryDisabled}
              label={retryLabel}
              onPress={onRetry}
              textStyle={styles.primaryButtonText}
            />
          ) : null}
          {secondaryActionLabel && onSecondaryAction ? (
            <ActionButton
              buttonStyle={styles.outlineButton}
              disabled={secondaryDisabled}
              label={secondaryActionLabel}
              onPress={onSecondaryAction}
              textStyle={styles.outlineButtonText}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Banner gangguan ringan di atas konten yang sudah tampil (FR-22). */
export function PraktikanInlineErrorBanner({
  title,
  message,
  onRetry,
  retryLabel = 'Coba Lagi',
  retryDisabled = false,
  onDismiss,
  dismissLabel = 'Tutup',
}: PraktikanInlineErrorBannerProps) {
  return (
    <View accessibilityLabel={title ? `${title}. ${message}` : message} accessibilityLiveRegion="polite" style={styles.banner}>
      <View style={styles.bannerTextWrap}>
        {title ? <Text style={styles.bannerTitle}>{title}</Text> : null}
        <Text style={styles.bannerText}>{message}</Text>
      </View>
      {onRetry ? (
        <ActionButton
          buttonStyle={styles.bannerAction}
          disabled={retryDisabled}
          label={retryLabel}
          onPress={onRetry}
          textStyle={styles.bannerActionText}
        />
      ) : null}
      {onDismiss ? (
        <ActionButton buttonStyle={styles.bannerAction} label={dismissLabel} onPress={onDismiss} textStyle={styles.bannerActionText} />
      ) : null}
    </View>
  );
}

/**
 * Layar saat akun Firebase ada tetapi profil Firestore gagal dimuat (`profileError || !profile`):
 * header halaman, keterangan gangguan, dan tombol keluar.
 */
export function PraktikanProfileErrorScreen({ title = 'SiPrak' }: PraktikanProfileErrorScreenProps) {
  const { user, profileError } = useAuth();
  const insets = useSafeAreaInsets();
  const detail =
    typeof profileError === 'string' && profileError.trim().length > 0
      ? profileError.trim()
      : 'Data profil akun belum ditemukan atau gagal dimuat.';

  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <HistoryHeader title={title} />
      <ScrollView contentContainerStyle={[styles.profileContent, { paddingBottom: insets.bottom + 24 }]}>
        <PraktikanErrorState title="Gagal Memuat Profil" message={user?.email ? `${detail}\n${user.email}` : detail} />
        <LogoutAction variant="block" />
      </ScrollView>
    </View>
  );
}

/** Layar untuk akun bukan Praktikan yang membuka halaman khusus Praktikan. */
export function PraktikanOnlyScreen({ title, message }: { title: string; message: string }) {
  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <HistoryHeader title={title} />
      <View style={styles.profileContent}>
        <PraktikanEmptyState title="Khusus Praktikan" message={message} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    backgroundColor: PAGE_BG,
    flex: 1,
  },
  center: {
    alignItems: 'center',
    flex: 1,
    gap: 10,
    justifyContent: 'center',
    padding: 24,
  },
  loadingTitle: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 16,
    textAlign: 'center',
  },
  loadingText: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
  },
  emptyCard: {
    ...EMPTY_CARD,
  },
  emptyTitle: {
    ...EMPTY_TITLE,
  },
  emptyText: {
    ...EMPTY_TEXT,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: C.accent,
    borderRadius: 17,
    height: 34,
    justifyContent: 'center',
    marginTop: 4,
    paddingHorizontal: 16,
  },
  primaryButtonText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 12.5,
  },
  outlineButton: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: C.accent,
    borderRadius: 17,
    borderWidth: 1,
    height: 34,
    justifyContent: 'center',
    marginTop: 4,
    paddingHorizontal: 16,
  },
  outlineButtonText: {
    color: C.accent,
    fontFamily: FONT.semibold,
    fontSize: 12.5,
  },
  errorCard: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: C.red,
    borderRadius: 18,
    borderWidth: 1,
    gap: 6,
    padding: 18,
  },
  errorTitle: {
    color: C.red,
    fontFamily: FONT.bold,
    fontSize: 15,
    textAlign: 'center',
  },
  errorText: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  banner: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: C.red,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bannerTextWrap: {
    flex: 1,
    gap: 2,
  },
  bannerTitle: {
    color: C.red,
    fontFamily: FONT.bold,
    fontSize: 12.5,
  },
  bannerText: {
    color: C.red,
    fontFamily: FONT.medium,
    fontSize: 12,
    lineHeight: 16,
  },
  bannerAction: {
    paddingVertical: 4,
  },
  bannerActionText: {
    color: C.red,
    fontFamily: FONT.bold,
    fontSize: 12,
  },
  profileContent: {
    gap: 14,
    paddingHorizontal: 26,
    paddingTop: 24,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.7,
  },
});

