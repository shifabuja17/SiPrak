import { Redirect } from 'expo-router';

/**
 * Tujuan deep link `siprak://payments` (kembali dari Snap Midtrans). Tagihan sekarang ada
 * di tab Presensi & Tagihan, jadi rute ini hanya meneruskan ke tab Tagihan.
 */
export default function PaymentsRedirect() {
  return <Redirect href={{ pathname: '/explore', params: { tab: 'tagihan' } }} />;
}
