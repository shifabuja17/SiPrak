import { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FigmaIcon } from '@/components/common/FigmaIcon';
import { BORDER_COLOR, CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { formatSessionDate } from '@/utils/session-time';

import { pickerStyles } from './time-picker';

/**
 * Pemilih tanggal bergaya sama dengan pemilih jam: kolom isian putih yang membuka modal
 * bawah berisi kalender (geser bulan dengan panah). Tanggal sebelum `minimumDate`
 * tidak bisa dipilih.
 */

const C = {
  ink: '#000000',
  accent: '#F47321',
  muted: '#8E8E93',
  grey: '#C7C7CC',
  white: '#FFFFFF',
};

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
/** Minggu dimulai Senin. */
const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function startOfDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Sel kalender bulan (month 0-11): null untuk kotak kosong sebelum tanggal 1. */
function monthCells(year: number, month: number): (number | null)[] {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leading = (new Date(year, month, 1).getDay() + 6) % 7;
  const cells: (number | null)[] = Array.from({ length: leading }, () => null);
  for (let day = 1; day <= daysInMonth; day += 1) cells.push(day);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

// ==========================================
// MODAL
// ==========================================

export function DatePickerModal(props: {
  visible: boolean;
  title?: string;
  value: Date;
  minimumDate?: Date;
  onClose: () => void;
  onSelect: (date: Date) => void;
}) {
  return (
    <Modal visible={props.visible} transparent animationType="slide" onRequestClose={props.onClose} statusBarTranslucent>
      {/* Isi dipasang ulang tiap modal dibuka, jadi kalender selalu mulai dari tanggal sekarang. */}
      {props.visible ? <SheetContent {...props} /> : null}
    </Modal>
  );
}

function SheetContent({
  title = 'Pilih Tanggal',
  value,
  minimumDate,
  onClose,
  onSelect,
}: {
  title?: string;
  value: Date;
  minimumDate?: Date;
  onClose: () => void;
  onSelect: (date: Date) => void;
}) {
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState(() => startOfDay(value));
  const [view, setView] = useState(() => ({ year: value.getFullYear(), month: value.getMonth() }));
  const cells = useMemo(() => monthCells(view.year, view.month), [view]);
  const minDay = minimumDate ? startOfDay(minimumDate) : null;
  const today = startOfDay(new Date());
  // Bulan sebelum bulan minimum tidak perlu dibuka.
  const canPrev = !minDay || view.year > minDay.getFullYear() || (view.year === minDay.getFullYear() && view.month > minDay.getMonth());

  const shift = (delta: number) =>
    setView(({ year, month }) => {
      const next = new Date(year, month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });

  return (
    <View style={pickerStyles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Tutup" />
      <View style={[pickerStyles.sheet, { paddingBottom: insets.bottom + 22 }]}>
        <View style={pickerStyles.handle} />
        <Text style={pickerStyles.title} accessibilityRole="header">
          {title}
        </Text>

        <Text style={styles.preview} accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit>
          {formatSessionDate(selected)}
        </Text>

        <View style={styles.calendar}>
          <View style={styles.monthRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Bulan sebelumnya"
              accessibilityState={{ disabled: !canPrev }}
              disabled={!canPrev}
              onPress={() => shift(-1)}
              style={({ pressed }) => [styles.arrow, !canPrev && styles.arrowDisabled, pressed && pickerStyles.pressed]}
            >
              <FigmaIcon name="arrowLeft2" size={18} color={canPrev ? C.ink : C.grey} />
            </Pressable>
            <Text style={styles.monthText}>
              {MONTH_NAMES[view.month]} {view.year}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Bulan berikutnya"
              onPress={() => shift(1)}
              style={({ pressed }) => [styles.arrow, pressed && pickerStyles.pressed]}
            >
              <FigmaIcon name="arrowRight2" size={18} color={C.ink} />
            </Pressable>
          </View>

          <View style={styles.week}>
            {WEEKDAYS.map((label) => (
              <Text key={label} style={styles.weekday}>
                {label}
              </Text>
            ))}
          </View>
          <View style={styles.days}>
            {cells.map((day, index) => {
              if (day === null) return <View key={`empty-${index}`} style={styles.dayCell} />;
              const date = new Date(view.year, view.month, day);
              const isSelected = sameDay(date, selected);
              const isToday = sameDay(date, today);
              const disabled = minDay !== null && date < minDay;
              return (
                <View key={day} style={styles.dayCell}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected, disabled }}
                    accessibilityLabel={formatSessionDate(date)}
                    disabled={disabled}
                    onPress={() => setSelected(date)}
                    style={({ pressed }) => [
                      styles.day,
                      isToday && !isSelected && styles.dayToday,
                      isSelected && styles.daySelected,
                      pressed && pickerStyles.pressed,
                    ]}
                  >
                    <Text style={[styles.dayText, disabled && styles.dayDisabled, isSelected && styles.dayTextSelected]}>
                      {day}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>

        <View style={pickerStyles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [pickerStyles.button, pickerStyles.cancel, pressed && pickerStyles.pressed]}
          >
            <Text style={pickerStyles.cancelText}>Batal</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onSelect(selected)}
            style={({ pressed }) => [pickerStyles.button, pickerStyles.confirm, pressed && pickerStyles.pressed]}
          >
            <Text style={pickerStyles.confirmText}>Pilih</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

// ==========================================
// KOLOM ISIAN
// ==========================================

/** Kolom tanggal putih ("Senin, 24 November 2026") yang membuka DatePickerModal. */
export function DateField({
  value,
  onChange,
  minimumDate,
  disabled = false,
  title,
  accessibilityLabel,
}: {
  value: Date;
  /** Tanggal terpilih; bagian jamnya dipertahankan dari `value`. */
  onChange: (value: Date) => void;
  minimumDate?: Date;
  disabled?: boolean;
  title?: string;
  accessibilityLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${accessibilityLabel ?? 'Tanggal'}: ${formatSessionDate(value)}`}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [pickerStyles.field, disabled && pickerStyles.disabled, pressed && pickerStyles.pressed]}
      >
        <Text style={pickerStyles.fieldText} numberOfLines={1}>
          {formatSessionDate(value)}
        </Text>
        <FigmaIcon name="calendar" size={18} color={C.accent} />
      </Pressable>

      <DatePickerModal
        visible={open}
        title={title ?? accessibilityLabel}
        value={value}
        minimumDate={minimumDate}
        onClose={() => setOpen(false)}
        onSelect={(date) => {
          const next = new Date(value);
          next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
          onChange(next);
          setOpen(false);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  preview: {
    color: C.accent,
    fontFamily: FONT.bold,
    fontSize: 24,
    letterSpacing: -0.8,
    textAlign: 'center',
  },
  calendar: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 18,
    borderWidth: 1,
    paddingBottom: 6,
    paddingHorizontal: 6,
    paddingTop: 10,
  },
  monthRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  arrow: {
    alignItems: 'center',
    borderColor: BORDER_COLOR,
    borderRadius: 17,
    borderWidth: 1,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  arrowDisabled: {
    opacity: 0.5,
  },
  monthText: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 15,
  },
  week: {
    flexDirection: 'row',
  },
  weekday: {
    color: C.muted,
    flex: 1,
    fontFamily: FONT.medium,
    fontSize: 12,
    paddingBottom: 4,
    textAlign: 'center',
  },
  days: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    alignItems: 'center',
    height: 42,
    justifyContent: 'center',
    width: `${100 / 7}%`,
  },
  day: {
    alignItems: 'center',
    borderRadius: 19,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  dayToday: {
    borderColor: C.accent,
    borderWidth: 1,
  },
  daySelected: {
    backgroundColor: C.accent,
  },
  dayText: {
    color: C.ink,
    fontFamily: FONT.semibold,
    fontSize: 14,
  },
  dayDisabled: {
    color: C.grey,
  },
  dayTextSelected: {
    color: C.white,
  },
});
