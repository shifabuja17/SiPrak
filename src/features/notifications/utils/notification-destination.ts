import { router } from 'expo-router';

/**
 * Halaman tujuan saat notifikasi diketuk (dari push maupun riwayat notifikasi).
 * Mengembalikan `false` bila jenis notifikasi tidak punya halaman tujuan.
 *
 * - Sesi dibuka / jadwal sesi berubah / status kehadiran diubah -> Detail Sesi & Presensi.
 * - Pengajuan izin baru (untuk Asprak) -> Detail Sesi Asprak, tab Pengajuan Izin.
 * - Masuk kelas baru -> Jadwal (Praktikan) atau Praktikum & Praktikan (Asprak).
 */
export function openNotificationDestination(data: Record<string, unknown> | undefined): boolean {
  const type = typeof data?.type === 'string' ? data.type : '';
  const sessionId = typeof data?.sessionId === 'string' ? data.sessionId : '';
  const role = typeof data?.role === 'string' ? data.role : '';

  try {
    if ((type === 'session_opened' || type === 'schedule_changed' || type === 'attendance_updated') && sessionId) {
      router.push({ pathname: '/attendance/[sessionId]', params: { sessionId } });
    } else if (type === 'schedule_changed') {
      router.push('/(tabs)/schedule');
    } else if (type === 'leave_submitted' && sessionId) {
      router.push({ pathname: '/assistant/session/[sessionId]', params: { sessionId, tab: 'izin' } });
    } else if (type === 'class_joined') {
      router.push(role === 'asprak' ? '/assistant/(tabs)/praktikum' : '/(tabs)/schedule');
    } else if (type === 'leave_accepted' || type === 'leave_rejected') {
      router.push('/(tabs)/leave');
    } else if (type.startsWith('fine_') || type.startsWith('payment_')) {
      // Notifikasi dari backend pembayaran (FR-36): buka tab Tagihan.
      router.push({ pathname: '/explore', params: { tab: 'tagihan' } });
    } else {
      return false;
    }
    return true;
  } catch (error) {
    console.warn('Gagal membuka halaman dari notifikasi:', error);
    return false;
  }
}
