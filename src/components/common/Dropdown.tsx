import { useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type HostInstance,
} from 'react-native';

import { FigmaIcon } from '@/components/common/FigmaIcon';
import { BORDER_COLOR, CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';

export interface DropdownOption {
  value: string;
  label: string;
  /** Keterangan kecil di bawah label, mis. ruangan & jam jadwal. */
  detail?: string;
}

const C = {
  ink: '#000000',
  accent: '#F47321',
  muted: '#8E8E93',
};

/** Tinggi maksimum menu; pilihan yang lebih banyak bisa digulir. */
const MENU_MAX_HEIGHT = 280;
const SCREEN_MARGIN = 16;
const GAP = 6;
/** Perkiraan tinggi satu pilihan (dengan / tanpa keterangan) untuk menentukan arah menu. */
const OPTION_HEIGHT = 46;
const OPTION_WITH_DETAIL_HEIGHT = 60;

interface Anchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Kolom pilihan putih. Saat ditekan, pilihan muncul sebagai menu melayang selebar kolom
 * (gaya sama dengan menu filter), menimpa konten tanpa menggesernya. Menu pindah ke atas
 * kolom bila ruang di bawah tidak cukup, dan bisa digulir bila pilihannya banyak.
 */
export default function Dropdown({
  value,
  options,
  onChange,
  placeholder = 'Pilih salah satu',
  disabled = false,
  accessibilityLabel,
}: {
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const triggerRef = useRef<HostInstance>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const selected = options.find((option) => option.value === value);

  const open = () => {
    triggerRef.current?.measureInWindow((x, y, width, height) => setAnchor({ x, y, width, height }));
  };
  const close = () => setAnchor(null);

  let menuStyle = null;
  if (anchor) {
    const width = Math.min(anchor.width, screenWidth - SCREEN_MARGIN * 2);
    const estimated = options.reduce(
      (sum, option) => sum + (option.detail ? OPTION_WITH_DETAIL_HEIGHT : OPTION_HEIGHT),
      12,
    );
    const height = Math.min(estimated, MENU_MAX_HEIGHT);
    const left = Math.min(Math.max(anchor.x, SCREEN_MARGIN), screenWidth - SCREEN_MARGIN - width);
    const below = anchor.y + anchor.height + GAP;
    const fitsBelow = below + height <= screenHeight - SCREEN_MARGIN;
    const top = fitsBelow ? below : Math.max(SCREEN_MARGIN, anchor.y - GAP - height);
    menuStyle = { left, top, width, maxHeight: MENU_MAX_HEIGHT };
  }

  return (
    <>
      <Pressable
        ref={triggerRef}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ expanded: anchor !== null, disabled }}
        disabled={disabled}
        onPress={open}
        style={({ pressed }) => [
          styles.field,
          anchor && styles.fieldOpen,
          disabled && styles.dim,
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.fieldText}>
          <Text style={[styles.value, !selected && styles.placeholder]} numberOfLines={1}>
            {selected ? selected.label : placeholder}
          </Text>
          {selected?.detail ? (
            <Text style={styles.detail} numberOfLines={1}>
              {selected.detail}
            </Text>
          ) : null}
        </View>
        <FigmaIcon name="dropdown" size={18} color={anchor ? C.accent : C.muted} />
      </Pressable>

      <Modal visible={anchor !== null} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Tutup pilihan" />
        {menuStyle ? (
          <View style={[styles.menu, menuStyle]}>
            <ScrollView bounces={false} contentContainerStyle={styles.menuContent} showsVerticalScrollIndicator>
              {options.length === 0 ? <Text style={styles.empty}>Tidak ada pilihan</Text> : null}
              {options.map((option) => {
                const active = option.value === value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="menuitem"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      onChange(option.value);
                      close();
                    }}
                    style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}
                  >
                    <View style={styles.fieldText}>
                      <Text style={[styles.itemText, active && styles.itemTextActive]} numberOfLines={2}>
                        {option.label}
                      </Text>
                      {option.detail ? (
                        <Text style={styles.detail} numberOfLines={1}>
                          {option.detail}
                        </Text>
                      ) : null}
                    </View>
                    {active ? <FigmaIcon name="acceptBold" size={18} color={C.accent} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  fieldOpen: {
    borderColor: C.accent,
  },
  dim: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.75,
  },
  fieldText: {
    flex: 1,
    gap: 2,
  },
  value: {
    color: C.ink,
    fontFamily: FONT.semibold,
    fontSize: 14,
  },
  placeholder: {
    color: C.muted,
    fontFamily: FONT.regular,
  },
  detail: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 12,
  },
  // Menu melayang, gaya sama dengan FilterDropdown.
  menu: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 15,
    borderWidth: 1,
    boxShadow: '0px 8px 24px rgba(0, 0, 0, 0.12)',
    overflow: 'hidden',
    position: 'absolute',
  },
  menuContent: {
    paddingVertical: 6,
  },
  item: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    minHeight: OPTION_HEIGHT,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  itemPressed: {
    backgroundColor: '#FDE3D3',
  },
  itemText: {
    color: C.ink,
    fontFamily: FONT.medium,
    fontSize: 14,
  },
  itemTextActive: {
    color: C.accent,
    fontFamily: FONT.semibold,
  },
  empty: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 13,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
});
