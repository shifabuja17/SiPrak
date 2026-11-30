import { Pressable, StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';

import { FigmaIcon } from '@/components/common/FigmaIcon';
import { BORDER_COLOR, CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';

const ACCENT = '#F47321';
const MUTED = '#8E8E93';

/**
 * Kolom cari bersama (cari kelas, ruangan, nama/NIM, dsb.): pil putih setinggi tombol
 * filter dengan garis abu-abu seperti kartu, ikon SEARCH di kiri, dan tombol hapus isi.
 */
export default function SearchField({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  style,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.field, style]}>
      <FigmaIcon name="search" size={16} color={ACCENT} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={MUTED}
        autoCorrect={false}
        autoCapitalize="none"
        style={styles.input}
        accessibilityLabel={accessibilityLabel ?? placeholder}
      />
      {value ? (
        <Pressable hitSlop={8} onPress={() => onChangeText('')} accessibilityRole="button" accessibilityLabel="Hapus pencarian">
          <FigmaIcon name="declineBold" size={16} color="#C7C7CC" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 17,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
  },
  input: {
    color: '#000000',
    flex: 1,
    fontFamily: FONT.regular,
    fontSize: 12.5,
    letterSpacing: -0.3,
    paddingVertical: 0,
  },
});
