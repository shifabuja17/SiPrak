import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { FONT } from '@/constants/fonts';

/**
 * Gaya seragam untuk setiap kartu "konten kosong" (mis. "Belum ada sesi..."): kartu putih
 * bergaris putus-putus abu-abu, radius 20, teks abu-abu di tengah. Layar yang punya
 * kartu kosong sendiri cukup menyebarkan konstanta ini ke style-nya supaya tampilannya sama.
 */
export const EMPTY_CARD: ViewStyle = {
  alignItems: 'center',
  backgroundColor: '#FFFFFF',
  borderColor: '#C7C7CC',
  borderRadius: 20,
  borderStyle: 'dashed',
  borderWidth: 1,
  gap: 4,
  justifyContent: 'center',
  paddingHorizontal: 20,
  paddingVertical: 18,
};

export const EMPTY_TITLE: TextStyle = {
  color: '#000000',
  fontFamily: FONT.bold,
  fontSize: 15,
  letterSpacing: -0.3,
  textAlign: 'center',
};

export const EMPTY_TEXT: TextStyle = {
  color: '#8E8E93',
  fontFamily: FONT.medium,
  fontSize: 13.5,
  letterSpacing: -0.2,
  lineHeight: 18,
  textAlign: 'center',
};

export default function EmptyCard({
  title,
  message,
  children,
  style,
}: {
  title?: string;
  message: string;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.card, style]} accessibilityLabel={title ? `${title}. ${message}` : message}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      <Text style={styles.text}>{message}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: EMPTY_CARD,
  title: EMPTY_TITLE,
  text: EMPTY_TEXT,
});
