/**
 * Pengganti dialog `Alert.alert` bawaan Android: bottom sheet bergaya SiPrak (sama
 * dengan ConfirmModal). Dipanggil lewat `Alert.alert` biasa karena react-native-shim
 * meneruskannya ke `showThemedAlert`; `<ThemedAlertHost />` dipasang sekali di root.
 *
 * File ini sengaja mengimpor `react-native` asli (dikecualikan di metro.config.js)
 * supaya tidak membentuk siklus dengan shim.
 */
import { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type AlertButton,
  type AlertOptions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FONT } from '@/constants/fonts';

const C = {
  ink: '#000000',
  accent: '#F47321',
  red: '#FF383C',
  muted: '#8E8E93',
  grey: '#C7C7CC',
  white: '#FFFFFF',
  page: '#F2F4F5',
  card: '#FFFFFF',
  border: '#D1D1D6',
};
const MAX_FONT_SCALE = 1;

interface AlertRequest {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
  options?: AlertOptions;
}

let nextId = 1;
let queue: AlertRequest[] = [];
let hostMounted = false;
const listeners = new Set<(items: AlertRequest[]) => void>();

function emit() {
  for (const listener of listeners) listener(queue);
}

/** Mengantrekan alert. Mengembalikan `false` bila host belum terpasang (pakai dialog bawaan). */
export function showThemedAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[],
  options?: AlertOptions,
): boolean {
  if (!hostMounted) return false;
  queue = [
    ...queue,
    { id: nextId++, title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }], options },
  ];
  emit();
  return true;
}

function close(request: AlertRequest, button?: AlertButton) {
  queue = queue.filter((item) => item.id !== request.id);
  emit();
  if (button) button.onPress?.();
  else request.options?.onDismiss?.();
}

export function ThemedAlertHost() {
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<AlertRequest[]>(queue);

  useEffect(() => {
    hostMounted = true;
    listeners.add(setItems);
    return () => {
      listeners.delete(setItems);
      hostMounted = listeners.size > 0;
    };
  }, []);

  const current = items[0];
  if (!current) return null;

  const cancelButton = current.buttons.find((button) => button.style === 'cancel');
  const dismissible = current.options?.cancelable ?? Boolean(cancelButton);
  // Urutan tampil: Batal di kiri/atas, aksi utama di kanan/bawah.
  const ordered = [...current.buttons].sort(
    (a, b) => Number(b.style === 'cancel') - Number(a.style === 'cancel'),
  );
  const stacked = ordered.length > 2;

  const dismiss = () => {
    if (!dismissible) return;
    close(current, cancelButton);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={dismiss} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} accessibilityLabel="Tutup" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 22 }]}>
          <View style={styles.handle} />
          <Text style={styles.title} maxFontSizeMultiplier={MAX_FONT_SCALE} accessibilityRole="header">
            {current.title}
          </Text>
          {current.message ? (
            <ScrollView style={styles.messageScroll} contentContainerStyle={styles.messageContent}>
              <Text style={styles.message} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {current.message}
              </Text>
            </ScrollView>
          ) : null}
          <View style={stacked ? styles.actionsStacked : styles.actions}>
            {ordered.map((button, index) => {
              const isCancel = button.style === 'cancel';
              const isDanger = button.style === 'destructive';
              return (
                <Pressable
                  key={`${button.text ?? 'ok'}-${index}`}
                  accessibilityRole="button"
                  onPress={() => close(current, button)}
                  style={({ pressed }) => [
                    styles.button,
                    !stacked && styles.buttonFlex,
                    isCancel ? styles.cancel : isDanger ? styles.danger : styles.confirm,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={isCancel ? styles.cancelText : styles.confirmText}
                    maxFontSizeMultiplier={MAX_FONT_SCALE}
                    numberOfLines={1}
                  >
                    {button.text ?? 'OK'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: C.page,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    gap: 12,
    maxHeight: '85%',
    paddingHorizontal: 22,
    paddingTop: 12,
  },
  handle: {
    alignSelf: 'center',
    backgroundColor: C.grey,
    borderRadius: 3,
    height: 5,
    width: 40,
  },
  title: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 22,
    letterSpacing: -1,
    textAlign: 'center',
  },
  messageScroll: {
    flexGrow: 0,
  },
  messageContent: {
    paddingHorizontal: 4,
  },
  message: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 13.5,
    letterSpacing: -0.2,
    lineHeight: 19,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  actionsStacked: {
    gap: 8,
    marginTop: 4,
  },
  button: {
    alignItems: 'center',
    borderRadius: 14,
    height: 46,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  buttonFlex: {
    flex: 1,
  },
  cancel: {
    backgroundColor: C.card,
    borderColor: C.border,
    borderWidth: 1,
  },
  confirm: {
    backgroundColor: C.accent,
  },
  danger: {
    backgroundColor: C.red,
  },
  cancelText: {
    color: C.ink,
    fontFamily: FONT.semibold,
    fontSize: 15,
  },
  confirmText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 15,
  },
  pressed: {
    opacity: 0.7,
  },
});
