import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { sheetStyles as S } from './sheet-styles';

interface ConfirmModalProps {
  visible: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  /** Tombol aksi merah (hapus, keluarkan, dsb.). */
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Konfirmasi berbentuk modal bawah: judul, pesan singkat, tombol Batal & aksi. */
export default function ConfirmModal({
  visible,
  title,
  message,
  confirmText = 'Konfirmasi',
  cancelText = 'Batal',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel} statusBarTranslucent>
      <View style={S.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="Tutup" />
        <View style={[S.sheet, { paddingBottom: insets.bottom + 22 }]}>
          <View style={S.handle} />
          <Text style={S.title} accessibilityRole="header">
            {title}
          </Text>
          {message ? <Text style={S.message}>{message}</Text> : null}

          <View style={S.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={onCancel}
              style={({ pressed }) => [S.button, S.cancel, pressed && S.pressed]}
            >
              <Text style={S.cancelText}>{cancelText}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onConfirm}
              style={({ pressed }) => [S.button, destructive ? S.danger : S.confirm, pressed && S.pressed]}
            >
              <Text style={S.confirmText}>{confirmText}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
