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
                <Text style={styles.title}>{title}</Text>
                {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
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
    backgroundColor: UI.page,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    gap: 6,
    padding: 22,
    paddingBottom: 32,
  },
  handle: { alignSelf: 'center', backgroundColor: UI.border, borderRadius: 5, height: 5, marginBottom: 8, width: 42 },
  header: { gap: 4, marginBottom: 8 },
  title: { fontFamily: FONT.extrabold, color: UI.ink, fontSize: 21 },
  subtitle: { fontFamily: FONT.regular, color: UI.muted, fontSize: 13, lineHeight: 19 },
  label: { fontFamily: FONT.bold, color: UI.ink, fontSize: 13, marginTop: 8 },
  requiredMark: { color: UI.danger },
  input: {
    fontFamily: FONT.regular,
    backgroundColor: UI.page,
    borderColor: UI.border,
    borderRadius: 11,
    borderWidth: 1,
    color: UI.ink,
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  inputError: { borderColor: UI.danger },
  fieldError: { fontFamily: FONT.regular, color: UI.danger, fontSize: 11, lineHeight: 16 },
  hint: { fontFamily: FONT.regular, color: UI.muted, fontSize: 11, lineHeight: 16 },
  row: { flexDirection: 'row', gap: 10 },
  col: { flex: 1, gap: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 4 },
  chip: {
    backgroundColor: UI.soft,
    borderColor: UI.line,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: UI.ink, borderColor: UI.ink },
  chipText: { fontFamily: FONT.semibold, color: UI.ink, fontSize: 12 },
  chipTextActive: { color: UI.onColor },
  submitErrorBox: { backgroundColor: UI.danger, borderRadius: 11, marginTop: 10, padding: 12 },
  submitErrorText: { fontFamily: FONT.regular, color: UI.onColor, fontSize: 12, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  cancelButton: {
    alignItems: 'center',
    borderColor: UI.border,
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 46,
    padding: 13,
  },
  cancelText: { fontFamily: FONT.bold, color: UI.ink, fontSize: 14 },
  saveButton: {
    alignItems: 'center',
    backgroundColor: UI.accent,
    borderRadius: 12,
    flex: 1.4,
    justifyContent: 'center',
    minHeight: 46,
    padding: 13,
  },
  savingRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  saveText: { fontFamily: FONT.bold, color: UI.onColor, fontSize: 14 },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.55 },
});
