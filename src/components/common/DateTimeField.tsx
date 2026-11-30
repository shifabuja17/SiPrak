import { DateField } from './date-picker';
import { DateClockField } from './time-picker';

export interface DateTimeFieldProps {
  mode: 'date' | 'time';
  value: Date;
  onChange: (value: Date) => void;
  disabled?: boolean;
  minimumDate?: Date;
  accessibilityLabel?: string;
}

/**
 * Kolom tanggal / jam. Keduanya membuka modal bawah bergaya SiPrak (kalender, atau
 * kolom gulir jam & menit), sama di Android, iOS, dan web.
 */
export default function DateTimeField({
  mode,
  value,
  onChange,
  disabled,
  minimumDate,
  accessibilityLabel,
}: DateTimeFieldProps) {
  if (mode === 'time') {
    return (
      <DateClockField value={value} onChange={onChange} disabled={disabled} accessibilityLabel={accessibilityLabel} />
    );
  }
  return (
    <DateField
      value={value}
      onChange={onChange}
      minimumDate={minimumDate}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
    />
  );
}
