import { useRef, useState, type ComponentRef } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FigmaIcon } from '@/components/common/FigmaIcon';
import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';

/**
 * Pemilih jam bergaya SiPrak: kolom isian putih yang membuka modal bawah berisi dua kolom
 * gulir (jam 00-23 & menit 00-59). Dipakai menggantikan isian jam manual.
 */

const C = {
  ink: '#000000',
  accent: '#F47321',
  muted: '#8E8E93',
  grey: '#C7C7CC',
  red: '#FF383C',
  white: '#FFFFFF',
};

const ITEM_HEIGHT = 44;
const LIST_HEIGHT = ITEM_HEIGHT * 5;
const HOURS = Array.from({ length: 24 }, (_, index) => index);
const MINUTES = Array.from({ length: 60 }, (_, index) => index);

export interface ClockTime {
  hour: number;
  minute: number;
}

const pad = (value: number) => String(value).padStart(2, '0');

export function formatClockTime(time: ClockTime): string {
  return `${pad(time.hour)}:${pad(time.minute)}`;
}

/** "13:05" -> { hour: 13, minute: 5 }; null bila bukan jam yang valid. */
export function parseClockTime(text: string): ClockTime | null {
  const match = /^(\d{1,2})[.:](\d{2})$/.exec(text.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour <= 23 && minute <= 59 ? { hour, minute } : null;
}

// ==========================================
// MODAL
// ==========================================

export function TimePickerSheet(props: {
  visible: boolean;
  title?: string;
  /** Jam awal yang terpilih saat modal dibuka (bawaan 07:00). */
  value: ClockTime | null;
  onClose: () => void;
  onSelect: (time: ClockTime) => void;
  /** Bila diisi, tampil tombol "Kosongkan" (jam opsional). */
  onClear?: () => void;
}) {
  return (
    <Modal visible={props.visible} transparent animationType="slide" onRequestClose={props.onClose} statusBarTranslucent>
      {/* Isi dipasang ulang tiap modal dibuka, jadi pilihan selalu mulai dari nilai sekarang. */}
      {props.visible ? <SheetContent {...props} /> : null}
    </Modal>
  );
}

function SheetContent({
  title = 'Pilih Jam',
  value,
  onClose,
  onSelect,
  onClear,
}: {
  title?: string;
  value: ClockTime | null;
  onClose: () => void;
  onSelect: (time: ClockTime) => void;
  onClear?: () => void;
}) {
  const insets = useSafeAreaInsets();
  // Nilai saat modal dibuka (untuk posisi gulir awal) dan pilihan yang sedang dibuat.
  const [start] = useState(() => ({ hour: value?.hour ?? 7, minute: value?.minute ?? 0 }));
  const [hour, setHour] = useState(start.hour);
  const [minute, setMinute] = useState(start.minute);

  return (
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Tutup" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 22 }]}>
        <View style={styles.handle} />
        <View style={styles.headerRow}>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {onClear ? (
            <Pressable hitSlop={8} onPress={onClear} accessibilityRole="button" style={styles.headerSide}>
              <Text style={styles.clear}>Kosongkan</Text>
            </Pressable>
          ) : null}
        </View>

        <Text style={styles.preview} accessibilityLiveRegion="polite">
          {formatClockTime({ hour, minute })} <Text style={styles.previewUnit}>WIB</Text>
        </Text>

        <View style={styles.columns}>
          <Column label="Jam" items={HOURS} initial={start.hour} selected={hour} onSelect={setHour} />
          <Text style={styles.colon}>:</Text>
          <Column label="Menit" items={MINUTES} initial={start.minute} selected={minute} onSelect={setMinute} />
        </View>

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [styles.button, styles.cancel, pressed && styles.pressed]}
          >
            <Text style={styles.cancelText}>Batal</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onSelect({ hour, minute })}
            style={({ pressed }) => [styles.button, styles.confirm, pressed && styles.pressed]}
          >
            <Text style={styles.confirmText}>Pilih</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function Column({
  label,
  items,
  initial,
  selected,
  onSelect,
}: {
  label: string;
  items: number[];
  /** Nilai saat modal dibuka; daftar digulir ke sini sekali. */
  initial: number;
  selected: number;
  onSelect: (value: number) => void;
}) {
  const listRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrolled = useRef(false);
  return (
    <View style={styles.column}>
      <Text style={styles.columnLabel}>{label}</Text>
      <View style={styles.listCard}>
        <ScrollView
          ref={listRef}
          style={styles.list}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
          onContentSizeChange={() => {
            // Pilihan awal ditaruh di tengah daftar.
            if (scrolled.current) return;
            scrolled.current = true;
            const y = Math.max(0, initial * ITEM_HEIGHT - (LIST_HEIGHT - ITEM_HEIGHT) / 2);
            listRef.current?.scrollTo({ y, animated: false });
          }}
        >
          {items.map((item) => {
            const active = item === selected;
            return (
              <Pressable
                key={item}
                accessibilityRole="button"
                accessibilityLabel={`${label} ${pad(item)}`}
                accessibilityState={{ selected: active }}
                onPress={() => onSelect(item)}
                style={({ pressed }) => [styles.item, active && styles.itemActive, pressed && !active && styles.itemPressed]}
              >
                <Text style={[styles.itemText, active && styles.itemTextActive]}>{pad(item)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

// ==========================================
// KOLOM ISIAN
// ==========================================

/**
 * Kolom jam (nilai "HH:MM" atau kosong) yang membuka TimePickerSheet saat ditekan.
 * `clearable` menampilkan tombol Kosongkan di modal untuk jam opsional.
 */
export function TimeField({
  value,
  onChange,
  placeholder = 'Pilih jam',
  disabled = false,
  error = false,
  clearable = false,
  title,
  accessibilityLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  error?: boolean;
  clearable?: boolean;
  title?: string;
  accessibilityLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const parsed = parseClockTime(value);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${accessibilityLabel ?? 'Jam'}: ${parsed ? formatClockTime(parsed) : 'belum dipilih'}`}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.field,
          error && styles.fieldError,
          disabled && styles.disabled,
          pressed && styles.pressed,
        ]}
      >
        <Text style={[styles.fieldText, !parsed && styles.placeholder]} numberOfLines={1}>
          {parsed ? `${formatClockTime(parsed)} WIB` : placeholder}
        </Text>
        <FigmaIcon name="time" size={18} color={parsed ? C.accent : C.muted} />
      </Pressable>

      <TimePickerSheet
        visible={open}
        title={title}
        value={parsed}
        onClose={() => setOpen(false)}
        onSelect={(time) => {
          onChange(formatClockTime(time));
          setOpen(false);
        }}
        onClear={
          clearable
            ? () => {
                onChange('');
                setOpen(false);
              }
            : undefined
        }
      />
    </>
  );
}

/** Versi `Date` dari TimeField (tanggalnya dipertahankan, hanya jam & menit yang diganti). */
export function DateClockField({
  value,
  onChange,
  disabled,
  accessibilityLabel,
}: {
  value: Date;
  onChange: (value: Date) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <TimeField
      value={formatClockTime({ hour: value.getHours(), minute: value.getMinutes() })}
      onChange={(text) => {
        const time = parseClockTime(text);
        if (!time) return;
        const next = new Date(value);
        next.setHours(time.hour, time.minute, 0, 0);
        onChange(next);
      }}
      title={accessibilityLabel}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
    />
  );
}

/** Gaya bersama modal pilih jam & tanggal. */
export const pickerStyles = StyleSheet.create({
  backdrop: {
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: PAGE_BG,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    gap: 12,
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
  headerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
  },
  title: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 22,
    letterSpacing: -1,
    textAlign: 'center',
  },
  headerSide: {
    position: 'absolute',
    right: 0,
  },
  clear: {
    color: C.red,
    fontFamily: FONT.semibold,
    fontSize: 13,
  },
  preview: {
    color: C.accent,
    fontFamily: FONT.bold,
    fontSize: 36,
    letterSpacing: -1,
    textAlign: 'center',
  },
  previewUnit: {
    color: C.muted,
    fontFamily: FONT.semibold,
    fontSize: 16,
  },
  columns: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  colon: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 24,
    marginTop: 22,
  },
  column: {
    flex: 1,
    gap: 6,
  },
  columnLabel: {
    color: C.muted,
    fontFamily: FONT.semibold,
    fontSize: 12.5,
    textAlign: 'center',
  },
  listCard: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    padding: 4,
  },
  list: {
    height: LIST_HEIGHT,
  },
  item: {
    alignItems: 'center',
    borderRadius: 12,
    height: ITEM_HEIGHT,
    justifyContent: 'center',
  },
  itemActive: {
    backgroundColor: C.accent,
  },
  itemPressed: {
    backgroundColor: '#FDE3D3',
  },
  itemText: {
    color: C.ink,
    fontFamily: FONT.medium,
    fontSize: 18,
  },
  itemTextActive: {
    color: C.white,
    fontFamily: FONT.bold,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  button: {
    alignItems: 'center',
    borderRadius: 14,
    flex: 1,
    height: 46,
    justifyContent: 'center',
  },
  cancel: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderWidth: 1,
  },
  confirm: {
    backgroundColor: C.accent,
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
  field: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 46,
    paddingHorizontal: 12,
  },
  fieldError: {
    borderColor: C.red,
  },
  fieldText: {
    color: C.ink,
    flex: 1,
    fontFamily: FONT.semibold,
    fontSize: 14,
  },
  placeholder: {
    color: C.muted,
    fontFamily: FONT.regular,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.7,
  },
});

const styles = pickerStyles;
