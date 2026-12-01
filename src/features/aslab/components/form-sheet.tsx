import type { ReactNode } from 'react';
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
  type TextInputProps,
} from 'react-native';

import { SHEET_COLORS, sheetStyles } from '@/components/common/sheet-styles';
import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { UI } from '@/features/praktikan/ui/praktikan-ui';

/** Bottom sheet form untuk modal Aslab (ruangan, kelas, kebijakan denda). */
export default function FormSheet({
  visible,
  title,
  subtitle,
  saving,
  submitError,
  submitLabel,
  onClose,
  onSubmit,
  children,
  overlay,
  headerAction,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  saving: boolean;
  submitError: string;
  submitLabel: string;
  onClose: () => void;
  onSubmit: () => void;
  children: ReactNode;
  /** Modal lain yang ditumpuk di atas sheet (mis. pemilih peta). */
  overlay?: ReactNode;
  /** Tombol kecil di pojok kanan atas, sejajar judul (mis. Bulk Insert). */
  headerAction?: ReactNode;
}) {
  const close = () => {
    if (!saving) onClose();
  };
  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.keyboard} behavior="padding">
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} disabled={saving} />
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            <View style={styles.card}>
              <View style={styles.handle} />
              <View style={styles.header}>
                <Text style={[styles.title, headerAction ? styles.titleWithAction : null]}>{title}</Text>
                {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
                {headerAction ? <View style={styles.headerAction}>{headerAction}</View> : null}
              </View>

              {children}

              {submitError ? (
                <View style={styles.submitErrorBox}>
                  <Text style={styles.submitErrorText}>{submitError}</Text>
                </View>
              ) : null}

              <View style={styles.actions}>
                <Pressable
                  onPress={close}
                  disabled={saving}
                  style={({ pressed }) => [styles.cancelButton, pressed && styles.pressed, saving && styles.disabled]}
                >
                  <Text style={styles.cancelText}>Batal</Text>
                </Pressable>
                <Pressable
                  onPress={onSubmit}
                  disabled={saving}
                  style={({ pressed }) => [styles.saveButton, pressed && styles.pressed, saving && styles.disabled]}
                >
                  {saving ? (
                    <View style={styles.savingRow}>
                      <ActivityIndicator size="small" color="#FFFFFF" />
                      <Text style={styles.saveText}>Menyimpan...</Text>
                    </View>
                  ) : (
                    <Text style={styles.saveText}>{submitLabel}</Text>
                  )}
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
      {overlay}
    </Modal>
  );
}

export function FieldLabel({ label, required = false }: { label: string; required?: boolean }) {
  return (
    <Text style={styles.label}>
      {label}
      {required ? <Text style={styles.requiredMark}> *</Text> : null}
    </Text>
  );
}

export function FieldError({ message }: { message?: string }) {
  return message ? <Text style={styles.fieldError}>{message}</Text> : null;
}

export function FieldInput({ error, style, ...props }: TextInputProps & { error?: string }) {
  return (
    <TextInput
      placeholderTextColor={UI.border}
      {...props}
      style={[styles.input, error ? styles.inputError : null, style]}
    />
  );
}

export function FieldHint({ children }: { children: ReactNode }) {
  return <Text style={styles.hint}>{children}</Text>;
}

export function FieldRow({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

export function FieldCol({ children }: { children: ReactNode }) {
  return <View style={styles.col}>{children}</View>;
}

/** Pilihan pil horizontal (mis. hari dalam jadwal). */
export function ChoiceChips<T extends string | number>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.chipWrap}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={String(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            disabled={disabled}
            onPress={() => onChange(option.value)}
            style={[styles.chip, active && styles.chipActive]}
          >
            <Text style={[styles.chipText, active && styles.chipTextActive]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  keyboard: { flex: 1 },
  backdrop: { backgroundColor: 'rgba(0, 0, 0, 0.45)', flex: 1, justifyContent: 'flex-end' },
  scroll: { flexGrow: 0, maxHeight: '92%', width: '100%' },
  scrollContent: { flexGrow: 1 },
  card: {
    backgroundColor: PAGE_BG,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    gap: 6,
    paddingBottom: 32,
    paddingHorizontal: 22,
    paddingTop: 12,
  },
  handle: { alignSelf: 'center', backgroundColor: SHEET_COLORS.grey, borderRadius: 3, height: 5, marginBottom: 6, width: 40 },
  header: { gap: 4, justifyContent: 'center', marginBottom: 6, minHeight: 30 },
  title: { color: SHEET_COLORS.ink, fontFamily: FONT.bold, fontSize: 22, letterSpacing: -1, textAlign: 'center' },
  titleWithAction: { paddingHorizontal: 72 },
  headerAction: { position: 'absolute', right: 0, top: 0 },
  subtitle: { color: SHEET_COLORS.muted, fontFamily: FONT.regular, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  label: { color: SHEET_COLORS.ink, fontFamily: FONT.semibold, fontSize: 13, marginTop: 8 },
  requiredMark: { color: SHEET_COLORS.red },
  input: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 11,
    borderWidth: 1,
    color: SHEET_COLORS.ink,
    fontFamily: FONT.medium,
    fontSize: 14,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  inputError: { borderColor: SHEET_COLORS.red },
  fieldError: { color: SHEET_COLORS.red, fontFamily: FONT.medium, fontSize: 11.5, lineHeight: 16 },
  hint: { color: SHEET_COLORS.muted, fontFamily: FONT.regular, fontSize: 11.5, lineHeight: 16 },
  row: { flexDirection: 'row', gap: 10 },
  col: { flex: 1, gap: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 4 },
  chip: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: SHEET_COLORS.accent,
    borderRadius: 17,
    borderWidth: 1,
    height: 34,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  chipActive: { backgroundColor: SHEET_COLORS.accent },
  chipText: { color: SHEET_COLORS.accent, fontFamily: FONT.semibold, fontSize: 12.5 },
  chipTextActive: { color: SHEET_COLORS.white },
  submitErrorBox: { ...sheetStyles.errorBox, marginTop: 10 },
  submitErrorText: { ...sheetStyles.error },
  actions: { ...sheetStyles.actions, marginTop: 16 },
  cancelButton: { ...sheetStyles.button, ...sheetStyles.cancel },
  cancelText: { ...sheetStyles.cancelText },
  saveButton: { ...sheetStyles.button, ...sheetStyles.confirm },
  savingRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  saveText: { ...sheetStyles.confirmText },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.5 },
});
