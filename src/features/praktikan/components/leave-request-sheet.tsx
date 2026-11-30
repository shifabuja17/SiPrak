import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { PraktikanErrorState } from '@/features/praktikan/components/praktikan-state-view';
import type { LeaveSubmittingStep } from '@/features/praktikan/hooks/use-praktikan-leave-requests';
import type {
  LeaveRequestDoc,
  LeaveRequestStatus,
  PraktikanSession,
  SessionAttendanceDoc,
  SubmitLeaveRequestOutcome,
} from '@/features/praktikan/types';
import {
  LEAVE_REASON_MAX_LENGTH,
  LEAVE_REASON_MIN_LENGTH,
  validateLeaveReason,
} from '@/features/praktikan/utils/leave-validation';

import { DETAIL_COLORS as C, SessionHeading, SessionInfoPills } from './session-detail-ui';

export interface LeaveRequestSheetProps {
  visible: boolean;
  sessions: PraktikanSession[];
  preselectedSession?: PraktikanSession | null;
  attendanceBySessionId: Record<string, SessionAttendanceDoc | null | undefined>;
  leaveBySessionId: Record<string, LeaveRequestDoc | null | undefined>;
  submitting: boolean;
  submittingStep?: LeaveSubmittingStep;
  error?: string | null;
  sessionsError?: string | null;
  attendanceError?: string | null;
  onRetryData?: () => void;
  onClearError?: () => void;
  onCancel: () => void;
  onSubmit: (sessionId: string, alasan: string) => Promise<SubmitLeaveRequestOutcome>;
}

const LEAVE_STATUS_LABELS: Record<LeaveRequestStatus, string> = {
  menunggu: 'Menunggu',
  diterima: 'Diterima',
  ditolak: 'Ditolak',
};

const SUBMITTING_STEP_LABELS: Record<LeaveSubmittingStep, string> = {
  idle: 'Mengirim...',
  classifying_ai: 'Menganalisis...',
  saving_firestore: 'Menyimpan...',
};

function getSessionBlockReason(
  session: PraktikanSession,
  attendanceBySessionId: Record<string, SessionAttendanceDoc | null | undefined>,
  leaveBySessionId: Record<string, LeaveRequestDoc | null | undefined>,
): string | null {
  if (attendanceBySessionId[session.id]) {
    // Rules menolak izin bila dokumen presensi sudah ada (termasuk koreksi Asprak).
    const recorded = attendanceBySessionId[session.id]?.status;
    return recorded === 'izin'
      ? 'Kamu sudah dicatat izin oleh asisten pada sesi ini'
      : recorded === 'tidak_hadir'
        ? 'Presensi kamu sudah dicatat asisten pada sesi ini'
        : 'Kamu sudah tercatat hadir pada sesi ini';
  }

  const existingLeave = leaveBySessionId[session.id];
  if (existingLeave) {
    // Izin yang ditolak boleh diajukan ulang selama sesinya belum selesai.
    if (existingLeave.status === 'ditolak') {
      return session.status === 'ditutup' ? 'Sesi sudah selesai, izin tidak dapat diajukan ulang' : null;
    }
    return `Izin sudah diajukan (${LEAVE_STATUS_LABELS[existingLeave.status]})`;
  }

  return null;
}

/**
 * Bottom sheet Pengajuan Izin sesuai frame Figma "SESI & PRESENSI - NGAJUIN IZIN": judul,
 * info sesi, kolom Alasan Ketidakhadiran, lalu tombol Batal / Ajukan Izin. Dipakai untuk
 * pengajuan baru maupun pengajuan ulang izin yang ditolak (FR-15).
 */
export function LeaveRequestSheet({
  visible,
  sessions,
  preselectedSession = null,
  attendanceBySessionId,
  leaveBySessionId,
  submitting,
  submittingStep = 'idle',
  error = null,
  sessionsError = null,
  attendanceError = null,
  onRetryData,
  onClearError,
  onCancel,
  onSubmit,
}: LeaveRequestSheetProps) {
  const insets = useSafeAreaInsets();
  const [alasan, setAlasan] = useState('');
  const [touched, setTouched] = useState(false);
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const localSubmittingRef = useRef(false);
  const onClearErrorRef = useRef(onClearError);
  onClearErrorRef.current = onClearError;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const preselectedSessionId = preselectedSession?.id ?? null;

  useEffect(() => {
    if (!visible) return;
    setAlasan('');
    setTouched(false);
    setAttemptedSubmit(false);
    setSubmitError(null);
    onClearErrorRef.current?.();
  }, [visible, preselectedSessionId]);

  // Sesi yang diajukan: sesi terpilih, atau sesi pertama yang masih bisa diajukan izin.
  const activeSession =
    preselectedSession ??
    sessions.find((item) => getSessionBlockReason(item, attendanceBySessionId, leaveBySessionId) === null) ??
    null;

  const blockReason = activeSession
    ? getSessionBlockReason(activeSession, attendanceBySessionId, leaveBySessionId)
    : null;
  const isResubmit = activeSession ? leaveBySessionId[activeSession.id]?.status === 'ditolak' : false;
  const dependencyError = preselectedSession ? attendanceError : (sessionsError ?? attendanceError);

  const trimmedLength = alasan.trim().length;
  const validationError = validateLeaveReason(alasan);
  const showInlineError = touched || attemptedSubmit || trimmedLength > LEAVE_REASON_MAX_LENGTH;
  const visibleValidationError = showInlineError ? validationError : null;

  const isFormBlocked = Boolean(dependencyError) || !activeSession || blockReason !== null;
  const isSubmitDisabled = submitting || isFormBlocked;
  const displayedSubmitError = error || submitError || null;

  function handleRequestClose() {
    if (submitting || localSubmittingRef.current) return;
    onClearErrorRef.current?.();
    onCancel();
  }

  async function handlePressSubmit() {
    if (submitting || localSubmittingRef.current) return;

    setAttemptedSubmit(true);
    setSubmitError(null);
    onClearErrorRef.current?.();

    if (dependencyError) {
      setSubmitError(dependencyError);
      return;
    }
    if (!activeSession) {
      setSubmitError('Belum ada sesi praktikum yang dapat diajukan izin.');
      return;
    }
    if (blockReason) {
      setSubmitError(blockReason);
      return;
    }
    if (validationError) return;

    localSubmittingRef.current = true;
    try {
      const outcome = await onSubmit(activeSession.id, alasan.trim());
      if (!outcome.ok && mountedRef.current) {
        setSubmitError('Pengajuan izin gagal dikirim. Periksa pesan error atau coba kembali.');
      }
    } catch (err) {
      if (mountedRef.current) {
        setSubmitError(err instanceof Error ? err.message : 'Terjadi kesalahan saat mengirim pengajuan izin.');
      }
    } finally {
      localSubmittingRef.current = false;
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleRequestClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleRequestClose} accessibilityLabel="Tutup" />

        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 18 }]}>
          <Text style={styles.sheetTitle} accessibilityRole="header">
            {isResubmit ? 'Ajukan Ulang Izin' : 'Pengajuan Izin'}
          </Text>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
            style={styles.scroll}
          >
            {activeSession ? (
              <View>
                <SessionHeading session={activeSession} />
                <SessionInfoPills session={activeSession} />
              </View>
            ) : (
              <Text style={styles.noticeText}>Belum ada sesi praktikum yang dapat diajukan izin.</Text>
            )}

            {dependencyError ? (
              <PraktikanErrorState
                title="Kelayakan Izin Belum Dapat Diperiksa"
                message={dependencyError}
                onRetry={onRetryData}
              />
            ) : blockReason ? (
              <View style={styles.blockedBox}>
                <Text style={styles.blockedText}>Tidak dapat mengajukan izin: {blockReason}.</Text>
              </View>
            ) : null}

            <View style={styles.inputSection}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>Alasan Ketidakhadiran</Text>
                {trimmedLength > 0 ? (
                  <Text style={[styles.counter, trimmedLength > LEAVE_REASON_MAX_LENGTH && styles.counterError]}>
                    {trimmedLength}/{LEAVE_REASON_MAX_LENGTH}
                  </Text>
                ) : null}
              </View>

              <TextInput
                editable={!submitting && !isFormBlocked}
                multiline
                textAlignVertical="top"
                onBlur={() => setTouched(true)}
                onChangeText={(value) => {
                  setAlasan(value);
                  if (submitError) setSubmitError(null);
                  if (error) onClearError?.();
                }}
                placeholder="Contoh: Saya tidak dapat hadir karena sakit demam dan berobat ke klinik."
                placeholderTextColor={C.muted}
                style={[
                  styles.textArea,
                  (visibleValidationError || displayedSubmitError) && styles.textAreaError,
                  (submitting || isFormBlocked) && styles.textAreaDisabled,
                ]}
                value={alasan}
              />

              <Text style={styles.helper}>
                Min. {LEAVE_REASON_MIN_LENGTH} karakter, maks. {LEAVE_REASON_MAX_LENGTH} karakter.
              </Text>

              {visibleValidationError ? <Text style={styles.errorText}>{visibleValidationError}</Text> : null}
              {displayedSubmitError ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorBoxText}>{displayedSubmitError}</Text>
                </View>
              ) : null}
            </View>
          </ScrollView>

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={submitting}
              onPress={handleRequestClose}
              style={({ pressed }) => [styles.button, styles.cancelButton, pressed && !submitting && styles.pressed]}
            >
              <Text style={styles.cancelText}>Batal</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: isSubmitDisabled, busy: submitting }}
              disabled={isSubmitDisabled}
              onPress={() => void handlePressSubmit()}
              style={({ pressed }) => [
                styles.button,
                styles.submitButton,
                isSubmitDisabled && !submitting && styles.submitDisabled,
                pressed && !isSubmitDisabled && styles.pressed,
              ]}
            >
              {submitting ? (
                <View style={styles.submittingRow}>
                  <ActivityIndicator size="small" color={C.white} />
                  <Text style={styles.submittingText} numberOfLines={1}>
                    {SUBMITTING_STEP_LABELS[submittingStep]}
                  </Text>
                </View>
              ) : (
                <Text style={[styles.submitText, isSubmitDisabled && styles.submitTextDisabled]}>
                  {isResubmit ? 'Ajukan Ulang' : 'Ajukan Izin'}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export default LeaveRequestSheet;

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: PAGE_BG,
    borderTopLeftRadius: 40,
    borderTopRightRadius: 40,
    maxHeight: '88%',
    paddingHorizontal: 26,
    paddingTop: 30,
  },
  sheetTitle: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 22,
    letterSpacing: -1,
    marginBottom: 12,
    textAlign: 'center',
  },
  scroll: {
    flexShrink: 1,
  },
  scrollContent: {
    gap: 16,
    paddingBottom: 4,
  },
  noticeText: {
    color: C.muted,
    fontFamily: FONT.medium,
    fontSize: 13.5,
    textAlign: 'center',
  },
  blockedBox: {
    backgroundColor: CARD_BG,
    borderColor: C.red,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  blockedText: {
    color: C.red,
    fontFamily: FONT.medium,
    fontSize: 12.5,
    lineHeight: 17,
  },
  inputSection: {
    gap: 8,
    marginTop: 8,
  },
  labelRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  label: {
    color: C.ink,
    fontFamily: FONT.semibold,
    fontSize: 15,
    letterSpacing: -0.5,
  },
  counter: {
    color: C.muted,
    fontFamily: FONT.medium,
    fontSize: 12,
  },
  counterError: {
    color: C.red,
  },
  textArea: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 14,
    borderWidth: 1,
    color: C.ink,
    fontFamily: FONT.regular,
    fontSize: 14.5,
    height: 100,
    letterSpacing: -0.2,
    lineHeight: 19,
    paddingHorizontal: 15,
    paddingTop: 12,
  },
  textAreaError: {
    borderColor: C.red,
  },
  textAreaDisabled: {
    opacity: 0.6,
  },
  helper: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 12.5,
    letterSpacing: -0.2,
  },
  errorText: {
    color: C.red,
    fontFamily: FONT.medium,
    fontSize: 12.5,
  },
  errorBox: {
    backgroundColor: CARD_BG,
    borderColor: C.red,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  errorBoxText: {
    color: C.red,
    fontFamily: FONT.medium,
    fontSize: 12.5,
    lineHeight: 17,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 26,
  },
  button: {
    alignItems: 'center',
    borderRadius: 14,
    flex: 1,
    height: 48,
    justifyContent: 'center',
  },
  cancelButton: {
    backgroundColor: CARD_BG,
    borderColor: C.grey,
    borderWidth: 1,
  },
  cancelText: {
    color: C.muted,
    fontFamily: FONT.semibold,
    fontSize: 18,
    letterSpacing: -0.5,
  },
  submitButton: {
    backgroundColor: C.accent,
  },
  submitDisabled: {
    backgroundColor: C.disabledBg,
    borderColor: C.grey,
    borderWidth: 1,
  },
  submitText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 18,
    letterSpacing: -0.5,
  },
  submitTextDisabled: {
    color: C.muted,
  },
  submittingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  submittingText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 14,
  },
  pressed: {
    opacity: 0.75,
  },
});
