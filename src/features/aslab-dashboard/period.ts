/**
 * Filter waktu dashboard Aslab (FR-30): hari ini, pekan ini (Senin–Minggu), bulan ini.
 * Semua batas dihitung dalam WIB (UTC+7) agar sama dengan jadwal praktikum.
 */

export type Period = 'today' | 'week' | 'month';

export const PERIOD_LABEL: Record<Period, string> = {
  today: 'Hari Ini',
  week: 'Pekan Ini',
  month: 'Bulan Ini',
};

export const PERIOD_OPTIONS = (Object.keys(PERIOD_LABEL) as Period[]).map((value) => ({
  value,
  label: PERIOD_LABEL[value],
}));

const TIME_ZONE = 'Asia/Jakarta';
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export interface PeriodRange {
  start: Date;
  /** Eksklusif. */
  end: Date;
  /** "23 - 29 November 2026", "November 2026", "Sabtu, 28 November 2026". */
  rangeLabel: string;
}

/** Tengah malam WIB untuk tanggal kalender WIB (y, m 0-11, d) sebagai Date UTC. */
function wibMidnight(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month, day) - WIB_OFFSET_MS);
}

function wibParts(date: Date): { year: number; month: number; day: number; weekday: number } {
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    // 0 = Senin ... 6 = Minggu
    weekday: (shifted.getUTCDay() + 6) % 7,
  };
}

export function periodRange(period: Period, now: Date = new Date()): PeriodRange {
  const { year, month, day, weekday } = wibParts(now);

  if (period === 'today') {
    const start = wibMidnight(year, month, day);
    return {
      start,
      end: new Date(start.getTime() + DAY_MS),
      rangeLabel: now.toLocaleDateString('id-ID', {
        timeZone: TIME_ZONE,
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
    };
  }

  if (period === 'week') {
    const start = wibMidnight(year, month, day - weekday);
    const end = new Date(start.getTime() + 7 * DAY_MS);
    const first = wibParts(start);
    const last = wibParts(new Date(end.getTime() - DAY_MS));
    const rangeLabel =
      first.month === last.month && first.year === last.year
        ? `${first.day} - ${last.day} ${MONTHS[last.month]} ${last.year}`
        : first.year === last.year
          ? `${first.day} ${MONTHS[first.month]} - ${last.day} ${MONTHS[last.month]} ${last.year}`
          : `${first.day} ${MONTHS[first.month]} ${first.year} - ${last.day} ${MONTHS[last.month]} ${last.year}`;
    return { start, end, rangeLabel };
  }

  const start = wibMidnight(year, month, 1);
  return {
    start,
    end: wibMidnight(year, month + 1, 1),
    rangeLabel: `${MONTHS[month]} ${year}`,
  };
}

export function inRange(date: Date | null, range: PeriodRange): boolean {
  if (!date) return false;
  const time = date.getTime();
  return time >= range.start.getTime() && time < range.end.getTime();
}
