import Svg, { Path } from 'react-native-svg';

/**
 * Ikon yang belum ada di ekspor Figma (assets/icons/figma). Ikon lain memakai `FigmaIcon`.
 * Digambar dengan gaya garis Iconly yang sama (viewBox 24, garis 1.5).
 */

/** Centang di tombol "Sudah Presensi". */
export function CheckIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5 12.5L10 17.5L19 7"
        stroke={color}
        strokeWidth={2.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Dompet, tombol Tagihan di Beranda. */
export function WalletIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20.5 8.2V6.6C20.5 5.2 19.4 4 18 4H6C4.6 4 3.5 5.2 3.5 6.6V17.4C3.5 18.8 4.6 20 6 20H18C19.4 20 20.5 18.8 20.5 17.4V15.8"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
      <Path
        d="M21 8.5H16.2C14.4 8.5 13 9.9 13 11.7V12.3C13 14.1 14.4 15.5 16.2 15.5H21V8.5Z"
        stroke={color}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <Path d="M16.5 12H16.8" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

/** Buku terbuka, filter kelas di Riwayat Kehadiran. */
export function BookIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 6.6C10.4 5.3 8 4.6 4.4 4.6H3V17.8H4.4C8 17.8 10.4 18.5 12 19.8C13.6 18.5 16 17.8 19.6 17.8H21V4.6H19.6C16 4.6 13.6 5.3 12 6.6Z"
        stroke={color}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <Path d="M12 6.6V19.8" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
    </Svg>
  );
}

/** Buku terbuka berisi penuh (ikon Pertemuan pada desain detail). */
export function BookBoldIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M2 5.5C2 4.7 2.7 4 3.5 4H8.5C10 4 11.25 5.2 11.25 6.7V20C10.6 19.4 9.7 19 8.7 19H3.5C2.7 19 2 18.3 2 17.5Z"
        fill={color}
      />
      <Path
        d="M22 5.5C22 4.7 21.3 4 20.5 4H15.5C14 4 12.75 5.2 12.75 6.7V20C13.4 19.4 14.3 19 15.3 19H20.5C21.3 19 22 18.3 22 17.5Z"
        fill={color}
      />
    </Svg>
  );
}

/** Corong, urutan Terbaru/Terlama di Riwayat Kehadiran. */
export function FunnelIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4.2 3.8H19.8C20.6 3.8 21 4.7 20.5 5.3L14.3 12.6V18.3C14.3 18.7 14.1 19 13.8 19.2L10.9 20.9C10.4 21.2 9.7 20.8 9.7 20.2V12.6L3.5 5.3C3 4.7 3.4 3.8 4.2 3.8Z"
        stroke={color}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
    </Svg>
  );
}
