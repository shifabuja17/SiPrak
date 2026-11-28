import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import PaymentsView, { type SessionInfo } from '@/features/payments/components/payments-view';
import { useMyFines } from '@/features/payments/hooks/use-my-fines';
import { PaymentError, payFine } from '@/features/payments/services/payment-api';
import type { Fine } from '@/features/payments/types';
import { usePraktikanSessions } from '@/features/praktikan/hooks/use-praktikan-sessions';
import { formatMeetingTitle } from '@/features/praktikan/utils/format';

/**
 * Tagihan & Riwayat Pembayaran Praktikan (FR-31, FR-33, FR-35, FR-37, FR-39).
 * Dibuka dari tombol tagihan di Beranda, notifikasi tagihan/pembayaran, dan deep link
 * `siprak://payments` setelah Snap selesai. `?tab=history` membuka tab riwayat.
 */
export default function PaymentsScreen() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const { fines, payments, loading, error } = useMyFines();
  const { sessions } = usePraktikanSessions();
  const [payingFineId, setPayingFineId] = useState<string | null>(null);
  const [payError, setPayError] = useState<string | null>(null);

  const sessionsById = useMemo<Record<string, SessionInfo>>(
    () =>
      Object.fromEntries(
        sessions.map((session) => [
          session.id,
          {
            name: session.practicumName,
            module: session.moduleTitle && session.moduleTitle !== '-' ? formatMeetingTitle(session.moduleTitle) : null,
            start: session.waktuMulai ?? null,
            end: session.waktuSelesai ?? null,
          },
        ]),
      ),
    [sessions],
  );

  const handlePay = async (fine: Fine) => {
    setPayError(null);
    setPayingFineId(fine.id);
    try {
      await payFine(fine.id);
    } catch (reason) {
      setPayError(reason instanceof PaymentError ? reason.message : 'Pembayaran belum bisa dimulai. Coba lagi.');
    } finally {
      setPayingFineId(null);
    }
  };

  return (
    <PaymentsView
      fines={fines}
      payments={payments}
      sessions={sessionsById}
      loading={loading}
      error={error}
      payingFineId={payingFineId}
      payError={payError}
      onPay={handlePay}
      onDismissPayError={() => setPayError(null)}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      initialTab={tab === 'history' ? 'history' : 'fines'}
    />
  );
}
