/** Utilitas form ruangan Aslab: parsing angka, format tampilan, dan titik lokasi awal. */

export const DEFAULT_ROOM_RADIUS_METERS = 50;

export interface RoomPreset {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radius: number;
}

/** Titik ruangan kampus FSM UNDIP untuk pilihan cepat di pemilih peta. */
export const ROOM_PRESETS: readonly RoomPreset[] = [
  { id: 'lab-b-informatika', name: 'Lab B Informatika', latitude: -7.0482375, longitude: 110.440765625, radius: DEFAULT_ROOM_RADIUS_METERS },
  { id: 'lab-c-informatika', name: 'Lab C Informatika', latitude: -7.0482375, longitude: 110.440765625, radius: DEFAULT_ROOM_RADIUS_METERS },
  { id: 'lab-d-informatika', name: 'Lab D Informatika', latitude: -7.0482375, longitude: 110.440765625, radius: DEFAULT_ROOM_RADIUS_METERS },
  { id: 'lab-gedung-ap', name: 'Lab Gedung AP', latitude: -7.0490375, longitude: 110.441484375, radius: DEFAULT_ROOM_RADIUS_METERS },
];

const NUMERIC_PATTERN = /^[+-]?\d+(\.\d+)?$/;

/** "-7,04" / "-7.04" -> -7.04; null bila bukan angka. */
export function parseNumericString(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = !trimmed.includes('.') ? trimmed.replace(',', '.') : trimmed;
  if (!NUMERIC_PATTERN.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Memastikan koordinat & radius valid (melempar Error berbahasa Indonesia). */
export function validateRoomCoordinates(lat: number, lng: number, radius: number): { lat: number; lng: number; radius: number } {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new Error('Latitude harus berupa angka antara -90 sampai 90.');
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) throw new Error('Longitude harus berupa angka antara -180 sampai 180.');
  if (!Number.isFinite(radius) || radius <= 0) throw new Error('Radius harus berupa angka lebih dari 0 meter.');
  return { lat: lat + 0, lng: lng + 0, radius };
}

export function formatRupiah(amount: number): string {
  const formatted = Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `Rp ${formatted}`;
}

export function formatShortCoordinate(lat: number, lng: number): string {
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}
