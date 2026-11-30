import { router } from 'expo-router';

/**
 * Halaman tujuan saat notifikasi diketuk (dari push maupun riwayat notifikasi).
 * Mengembalikan `false` bila jenis notifikasi tidak punya halaman tujuan.
 */
export function openNotificationDestination(data: Record<string, unknown> | undefined): boolean {
  const type = typeof data?.type === 'string' ? data.type : '';
  const sessionId = typeof data?.sessionId === 'string' ? data.sessionId : '';

  try {
    if (type === 'session_opened' && sessionId) {
      router.push({ pathname: '/attendance/[sessionId]', params: { sessionId } });
    } else if (type === 'schedule_changed') {
      router.push('/(tabs)/schedule');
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
