import { router } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { FONT } from '@/constants/fonts';
import { PraktikanInlineErrorBanner } from '@/features/praktikan/components/praktikan-state-view';
import { useSessionAttendance } from '@/features/praktikan/hooks/use-session-attendance';
import type {
  LeaveRequestStatus,
  PraktikanSession,
} from '@/features/praktikan/types';
import { formatAttendanceTimeWIB } from '@/features/praktikan/utils/format';

type ButtonVariant = 'ACTIVE' | 'DISABLED' | 'SUCCESS';

interface ButtonState {
  label: string;
  variant: ButtonVariant;
  disabled: boolean;
}

interface PraktikanAttendanceSectionProps {
  session: PraktikanSession;
  leaveStatus: LeaveRequestStatus | null;
  leaveStatusLoading: boolean;
}

/**
 * Ringkasan status presensi di Detail Sesi. Presensi sendiri dilakukan di halaman
 * terpisah `/attendance/[sessionId]` yang memeriksa lokasi.
 */
export default function PraktikanAttendanceSection({
  session,
  leaveStatus,
  leaveStatusLoading,
}: PraktikanAttendanceSectionProps) {
  const {
    attendance,
    loading,
    error,
    clearError,
    retry,
  } = useSessionAttendance(session.id);

  const isCheckingStatus = loading || leaveStatusLoading;

  function getButtonState(): ButtonState {
    if (attendance !== null && attendance.status === 'tidak_hadir') {
      return {
        label: 'Ditandai Tidak Hadir oleh Asisten',
        variant: 'DISABLED',
        disabled: true,
      };
    }

    if (attendance !== null) {
      const formattedTime = formatAttendanceTimeWIB(attendance.waktu ?? attendance.correctedAt ?? null);

      return {
        label: formattedTime
          ? `Anda Sudah Presensi pada ${formattedTime}`
          : 'Anda Sudah Presensi',
        variant: 'SUCCESS',
        disabled: true,
      };
    }

    if (isCheckingStatus) {
      return {
        label: 'Memeriksa status izin dan presensi...',
        variant: 'DISABLED',
        disabled: true,
      };
    }

    if (leaveStatus === 'diterima') {
      return {
        label: 'Izin Diterima - Tidak Perlu Presensi',
        variant: 'SUCCESS',
        disabled: true,
      };
    }

    if (session.status === 'dibuka') {
      return {
        label: 'Buka Halaman Presensi',
        variant: 'ACTIVE',
        disabled: false,
      };
    }

    if (session.status === 'ditutup') {
      return {
        label: 'Sesi Telah Ditutup - Tidak Hadir',
        variant: 'DISABLED',
        disabled: true,
      };
    }

    return {
      label: 'Sesi Belum Dibuka Asisten',
      variant: 'DISABLED',
      disabled: true,
    };
  }

  const buttonState = getButtonState();
  const isInteractive = !buttonState.disabled;

  function handleOpenAttendance() {
    if (buttonState.disabled) return;

    clearError();

    router.push({
      pathname: '/attendance/[sessionId]',
      params: { sessionId: session.id },
    });
  }

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: buttonState.disabled }}
        disabled={buttonState.disabled}
        onPress={handleOpenAttendance}
        style={({ pressed }) => [
          styles.button,
          buttonState.variant === 'ACTIVE' && styles.buttonActive,
          buttonState.variant === 'DISABLED' && styles.buttonDisabled,
          buttonState.variant === 'SUCCESS' && styles.buttonSuccess,
          pressed && isInteractive && styles.pressed,
        ]}
      >
        {isCheckingStatus ? (
          <View style={styles.buttonLoadingRow}>
            <ActivityIndicator
              size="small"
              color={buttonState.variant === 'ACTIVE' ? '#FFFFFF' : '#666666'}
            />
            <Text
              style={[
                styles.buttonText,
                styles.buttonTextDisabled,
              ]}
            >
              {buttonState.label}
            </Text>
          </View>
        ) : (
          <Text
            style={[
              styles.buttonText,
              buttonState.variant === 'ACTIVE' && styles.buttonTextActive,
              buttonState.variant === 'DISABLED' && styles.buttonTextDisabled,
              buttonState.variant === 'SUCCESS' && styles.buttonTextSuccess,
            ]}
          >
            {buttonState.variant === 'SUCCESS' ? '✓  ' : ''}
            {buttonState.label}
          </Text>
        )}
      </Pressable>

      {error ? (
        <PraktikanInlineErrorBanner
          title="Gangguan Presensi"
          message={error}
          onRetry={retry}
          onDismiss={clearError}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  button: {
    alignItems: 'center',
    borderRadius: 999,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 22,
  },
  buttonActive: {
    backgroundColor: '#111014',
  },
  buttonDisabled: {
    backgroundColor: '#E5E5E5',
  },
  buttonSuccess: {
    backgroundColor: '#111014',
  },
  buttonLoadingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  buttonText: {
    fontFamily: FONT.bold,
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
  },
  buttonTextActive: {
    color: '#FFFFFF',
  },
  buttonTextDisabled: {
    color: '#666666',
  },
  buttonTextSuccess: {
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.65,
  },
});
