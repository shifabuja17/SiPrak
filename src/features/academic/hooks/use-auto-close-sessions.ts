import { useEffect, useRef } from 'react';

import { isSessionOverdue, type SessionTimes } from '../session-timing';
import { autoCloseSession } from '../services/session-service';

type ClosableSession = SessionTimes & { id: string; status: string };

/** setTimeout di Android/iOS tidak andal untuk jeda sangat panjang; cek ulang paling lambat tiap 1 jam. */
const MAX_TIMER_MS = 60 * 60 * 1000;

/**
 * Menutup otomatis sesi berstatus dibuka begitu jam selesainya lewat, selama aplikasi
 * terbuka. Sesi yang sudah lewat saat daftar dimuat langsung ditutup; sisanya diberi
 * timer sampai jam selesainya. Siapa pun yang membuka aplikasi lebih dulu (Asprak,
 * Aslab, atau Praktikan kelas itu) yang menutupnya; rules menolak penutupan sebelum
 * waktunya, dan presensi setelah jam selesai sudah ditolak rules walau sesi belum ditutup.
 */
export function useAutoCloseSessions(sessions: readonly ClosableSession[], enabled = true): void {
  // Sesi yang sedang/sudah dicoba ditutup, agar tidak ditulis berulang.
  const attempted = useRef(new Set<string>());

  const openKey = sessions
    .filter((session) => session.status === 'dibuka' && session.waktuSelesai)
    .map((session) => `${session.id}@${session.waktuSelesai!.getTime()}`)
    .sort()
    .join('|');

  useEffect(() => {
    if (!enabled || !openKey) return;
    const targets = openKey.split('|').map((entry) => {
      const [id, end] = entry.split('@');
      return { id, end: Number(end) };
    });

    const close = (id: string) => {
      if (attempted.current.has(id)) return;
      attempted.current.add(id);
      autoCloseSession(id).catch((error: Error) => {
        // Boleh dicoba lagi nanti (mis. koneksi putus).
        attempted.current.delete(id);
        console.warn(`Sesi ${id} gagal ditutup otomatis:`, error.message);
      });
    };

    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const schedule = (id: string, end: number) => {
      const now = Date.now();
      if (isSessionOverdue({ status: 'dibuka', waktuMulai: null, waktuSelesai: new Date(end) }, now)) {
        close(id);
        return;
      }
      // +1 detik agar jam server pasti sudah melewati jam selesai; jeda panjang dipecah.
      const delay = Math.min(end - now + 1000, MAX_TIMER_MS);
      timers.set(id, setTimeout(() => schedule(id, end), delay));
    };
    targets.forEach(({ id, end }) => schedule(id, end));
    return () => timers.forEach(clearTimeout);
  }, [enabled, openKey]);
}
