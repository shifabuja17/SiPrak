import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { FigmaIcon, type FigmaIconName } from '@/components/common/FigmaIcon';
import SegmentedTabs from '@/components/common/SegmentedTabs';
import { BORDER_COLOR, CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import {
  PraktikanInlineErrorBanner,
  PraktikanLoadingState,
} from '@/features/praktikan/components/praktikan-state-view';
import { BackLink, Screen, ScreenTitle } from '@/features/praktikan/ui/praktikan-ui';

import { isFinePayable, type Fine, type FineStatus, type Payment, type PaymentStatus } from '../types';

/**
 * Halaman Tagihan Praktikan: tab "Tagihan" (FR-31, FR-35, FR-39) dan
 * "Riwayat Pembayaran" (FR-37). Tampilan murni; data & aksi datang dari props.
 */

const TIME_ZONE = 'Asia/Jakarta';
const C = {
  ink: '#000000',
  muted: '#8E8E93',
  accent: '#F47321',
  sky: '#65D0F4',
  green: '#34C759',
  yellow: '#FFCC00',
  red: '#FF383C',
  grey: '#C7C7CC',
  white: '#FFFFFF',
};

const FLOWERS_IMAGE = require('../../../../assets/icons/figma/FLOWERS.png');

export interface SessionInfo {
  name: string;
  module: string | null;
  start: Date | null;
  end: Date | null;
}

type TabKey = 'fines' | 'history';

const FINE_CHIP: Record<FineStatus, { label: string; bg: string; fg: string }> = {
  unpaid: { label: 'BELUM DIBAYAR', bg: C.red, fg: C.white },
  pending: { label: 'MENUNGGU', bg: C.yellow, fg: C.ink },
  paid: { label: 'LUNAS', bg: C.green, fg: C.white },
  failed: { label: 'GAGAL', bg: C.red, fg: C.white },
  expired: { label: 'KEDALUWARSA', bg: '#F2F2F7', fg: C.muted },
  waived: { label: 'DIBEBASKAN', bg: '#F2F2F7', fg: C.muted },
};

const PAYMENT_CHIP: Record<PaymentStatus, { label: string; bg: string; fg: string }> = {
  pending: { label: 'MENUNGGU', bg: C.yellow, fg: C.ink },
  success: { label: 'BERHASIL', bg: C.green, fg: C.white },
  failed: { label: 'GAGAL', bg: C.red, fg: C.white },
  expired: { label: 'KEDALUWARSA', bg: '#F2F2F7', fg: C.muted },
};

const PAY_LABEL: Partial<Record<FineStatus, string>> = {
  unpaid: 'Bayar',
  pending: 'Lanjutkan Bayar',
  failed: 'Bayar Ulang',
  expired: 'Bayar Ulang',
};

const PAYMENT_TYPE_LABEL: Record<string, string> = {
  credit_card: 'Kartu Kredit',
  bank_transfer: 'Transfer Bank (VA)',
  echannel: 'Mandiri Bill',
  permata: 'Permata VA',
  gopay: 'GoPay',
  qris: 'QRIS',
  shopeepay: 'ShopeePay',
  cstore: 'Gerai Retail',
  akulaku: 'Akulaku',
  kredivo: 'Kredivo',
};

function rupiah(amount: number): string {
  return `Rp${Math.round(amount).toLocaleString('id-ID')}`;
}

function clock(date: Date): string {
  return date
    .toLocaleTimeString('id-ID', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false })
    .replace('.', ':');
}

/** "Selasa, 24 November · 13:00 - 15:00 WIB" */
function sessionLine(session: SessionInfo | undefined): string | null {
  if (!session?.start) return null;
  const day = session.start.toLocaleDateString('id-ID', {
    timeZone: TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const range = session.end ? `${clock(session.start)} - ${clock(session.end)} WIB` : `${clock(session.start)} WIB`;
  return `${day} · ${range}`;
}

/** "24 Nov 2026" */
function shortDate(date: Date | null): string {
  if (!date) return '-';
  return date.toLocaleDateString('id-ID', { timeZone: TIME_ZONE, day: 'numeric', month: 'short', year: 'numeric' });
}

/** "24 Nov 2026, 13:20 WIB" */
function dateTime(date: Date | null): string {
  if (!date) return '-';
  return `${shortDate(date)}, ${clock(date)} WIB`;
}

function lateReason(fine: Fine): string {
  const minutes = fine.lateMinutes !== null && fine.lateMinutes > 0 ? ` ${Math.round(fine.lateMinutes)} menit` : '';
  const at = fine.attendedAt ? ` · presensi ${clock(fine.attendedAt)} WIB` : '';
  return `Terlambat presensi${minutes}${at}`;
}

function paymentTypeLabel(type: string | null): string | null {
  if (!type) return null;
  return PAYMENT_TYPE_LABEL[type] ?? type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function PaymentsView({
  fines,
  payments,
  sessions,
  loading,
  error,
  payingFineId,
  payError,
  onPay,
  onDismissPayError,
  onBack,
  initialTab = 'fines',
}: {
  fines: readonly Fine[];
  payments: readonly Payment[];
  sessions: Readonly<Record<string, SessionInfo>>;
  loading: boolean;
  error: string | null;
  /** Tagihan yang sedang diproses tombol bayarnya. */
  payingFineId: string | null;
  payError: string | null;
  onPay: (fine: Fine) => void;
  onDismissPayError?: () => void;
  onBack: () => void;
  initialTab?: TabKey;
}) {
  const [tab, setTab] = useState<TabKey>(initialTab);

  const outstanding = fines.filter((fine) => fine.status !== 'paid' && fine.status !== 'waived');
  const outstandingTotal = outstanding.reduce((sum, fine) => sum + fine.amount, 0);
  const paidCount = fines.filter((fine) => fine.status === 'paid').length;
  const finesById = Object.fromEntries(fines.map((fine) => [fine.id, fine]));

  return (
    <Screen>
      <View style={styles.header}>
        <BackLink label="Kembali" onPress={onBack} />
        <ScreenTitle title="Tagihan" />
      </View>

      <SegmentedTabs<TabKey>
        options={[
          { key: 'fines', label: 'Tagihan' },
          { key: 'history', label: 'Riwayat Pembayaran' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {error ? <PraktikanInlineErrorBanner title="Gagal Memuat Tagihan" message={error} /> : null}
      {payError ? (
        <PraktikanInlineErrorBanner title="Pembayaran Belum Dimulai" message={payError} onDismiss={onDismissPayError} />
      ) : null}

      {loading ? (
        <PraktikanLoadingState title="Memuat Tagihan" message="Mengambil tagihan kamu..." />
      ) : tab === 'fines' ? (
        <>
          <View style={styles.summary}>
            <Image source={FLOWERS_IMAGE} style={styles.summaryFlower} contentFit="contain" />
            <Text style={styles.summaryLabel}>Belum Dibayar</Text>
            <Text style={styles.summaryAmount}>{rupiah(outstandingTotal)}</Text>
            <Text style={styles.summaryMeta}>
              {outstanding.length} tagihan · {paidCount} lunas
            </Text>
          </View>

          {fines.length === 0 ? (
            <EmptyCard text="Kamu tidak punya tagihan denda" />
          ) : (
            <View style={styles.list}>
              {fines.map((fine) => (
                <FineCard
                  key={fine.id}
                  fine={fine}
                  session={fine.sessionId ? sessions[fine.sessionId] : undefined}
                  paying={payingFineId === fine.id}
                  disabled={payingFineId !== null}
                  onPay={() => onPay(fine)}
                />
              ))}
            </View>
          )}
        </>
      ) : payments.length === 0 ? (
        <EmptyCard text="Riwayat pembayaran kamu akan muncul di sini" />
      ) : (
        <View style={styles.list}>
          {payments.map((payment) => (
            <PaymentCard
              key={payment.orderId}
              payment={payment}
              fine={finesById[payment.fineId]}
              session={payment.sessionId ? sessions[payment.sessionId] : undefined}
            />
          ))}
        </View>
      )}
    </Screen>
  );
}

// ==========================================
// KARTU
// ==========================================

function CardHeader({ title, chip }: { title: string; chip: { label: string; bg: string; fg: string } }) {
  return (
    <View style={styles.cardHeader}>
      <Text style={styles.cardTitle} numberOfLines={1}>
        {title}
      </Text>
      <View style={[styles.chip, { backgroundColor: chip.bg }]}>
        <Text style={[styles.chipText, { color: chip.fg }]}>{chip.label}</Text>
      </View>
    </View>
  );
}

function Meta({ icon, children }: { icon: FigmaIconName; children: ReactNode }) {
  return (
    <View style={styles.metaRow}>
      <FigmaIcon name={icon} size={13} color={C.accent} />
      <Text style={styles.metaText} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

function FineCard({
  fine,
  session,
  paying,
  disabled,
  onPay,
}: {
  fine: Fine;
  session: SessionInfo | undefined;
  paying: boolean;
  disabled: boolean;
  onPay: () => void;
}) {
  const payLabel = isFinePayable(fine.status) ? PAY_LABEL[fine.status] : undefined;
  const line = sessionLine(session);

  return (
    <View style={styles.card}>
      <CardHeader title={session?.name ?? 'Sesi praktikum'} chip={FINE_CHIP[fine.status]} />
      {session?.module ? <Text style={styles.cardModule}>{session.module}</Text> : null}
      <View style={styles.metaList}>
        {line ? <Meta icon="calendarBold">{line}</Meta> : null}
        <Meta icon="timeBold">{lateReason(fine)}</Meta>
        {fine.status === 'paid' && fine.paidAt ? <Meta icon="permitBold">Lunas {dateTime(fine.paidAt)}</Meta> : null}
        {fine.status === 'waived' ? <Meta icon="permitBold">Dibebaskan karena izin diterima</Meta> : null}
      </View>

      <View style={styles.cardFooter}>
        <Text style={[styles.amount, fine.status === 'waived' && styles.amountWaived]}>{rupiah(fine.amount)}</Text>
        {payLabel ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${payLabel} denda ${rupiah(fine.amount)}`}
            accessibilityState={{ disabled, busy: paying }}
            disabled={disabled}
            onPress={onPay}
            style={({ pressed }) => [styles.payButton, (pressed || disabled) && !paying && styles.pressed]}
          >
            {paying ? <ActivityIndicator size="small" color={C.white} /> : <Text style={styles.payText}>{payLabel}</Text>}
          </Pressable>
        ) : null}
      </View>
      {fine.status === 'pending' ? (
        <Text style={styles.hint}>Menunggu konfirmasi pembayaran dari Midtrans.</Text>
      ) : fine.status === 'failed' || fine.status === 'expired' ? (
        <Text style={styles.hint}>Pembayaran sebelumnya tidak berhasil. Bayar ulang tanpa tagihan baru.</Text>
      ) : null}
    </View>
  );
}

function PaymentCard({
  payment,
  fine,
  session,
}: {
  payment: Payment;
  fine: Fine | undefined;
  session: SessionInfo | undefined;
}) {
  const method = paymentTypeLabel(payment.paymentType);
  const transactionAt = payment.paidAt ?? payment.transactionAt ?? payment.createdAt;

  return (
    <View style={styles.card}>
      <CardHeader title={session?.name ?? 'Sesi praktikum'} chip={PAYMENT_CHIP[payment.status]} />
      {session?.module ? <Text style={styles.cardModule}>{session.module}</Text> : null}
      <View style={styles.metaList}>
        <Meta icon="calendarBold">Tagihan {shortDate(fine?.createdAt ?? null)}</Meta>
        <Meta icon="timeBold">Transaksi {dateTime(transactionAt)}</Meta>
      </View>
      <View style={styles.cardFooter}>
        <Text style={styles.amount}>{rupiah(payment.amount)}</Text>
        {method ? <Text style={styles.method}>{method}</Text> : null}
      </View>
    </View>
  );
}

function EmptyCard({ text }: { text: string }) {
  return (
    <View style={styles.emptyCard}>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: 12,
  },
  list: {
    gap: 10,
  },

  // Ringkasan (biru, bunga FLOWERS di kanan)
  summary: {
    backgroundColor: C.sky,
    borderRadius: 24,
    gap: 2,
    overflow: 'hidden',
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  summaryFlower: {
    height: 230,
    position: 'absolute',
    right: -95,
    top: -40,
    width: 230,
  },
  summaryLabel: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 14,
  },
  summaryAmount: {
    color: C.white,
    fontFamily: FONT.extrabold,
    fontSize: 32,
    letterSpacing: -1,
  },
  summaryMeta: {
    color: C.white,
    fontFamily: FONT.medium,
    fontSize: 12,
  },

  // Kartu (proporsi sama dengan kartu Riwayat Kehadiran)
  card: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 18,
    borderWidth: 1,
    paddingBottom: 14,
    paddingHorizontal: 16,
    paddingTop: 13,
  },
  cardHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 8,
  },
  cardTitle: {
    color: C.ink,
    flex: 1,
    fontFamily: FONT.bold,
    fontSize: 14,
    letterSpacing: -0.3,
    lineHeight: 18,
  },
  chip: {
    alignItems: 'center',
    borderRadius: 9,
    height: 18,
    justifyContent: 'center',
    marginRight: -3,
    marginTop: -1,
    paddingHorizontal: 10,
  },
  chipText: {
    fontFamily: FONT.bold,
    fontSize: 7.5,
    letterSpacing: 0.2,
  },
  cardModule: {
    color: C.accent,
    fontFamily: FONT.semibold,
    fontSize: 13,
    letterSpacing: -0.2,
    lineHeight: 17,
    marginTop: 2,
  },
  metaList: {
    gap: 4,
    marginTop: 8,
  },
  metaRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  metaText: {
    color: C.accent,
    flexShrink: 1,
    fontFamily: FONT.medium,
    fontSize: 11,
    letterSpacing: -0.15,
    lineHeight: 15,
  },
  cardFooter: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  amount: {
    color: C.ink,
    fontFamily: FONT.extrabold,
    fontSize: 18,
    letterSpacing: -0.4,
  },
  amountWaived: {
    color: C.muted,
    textDecorationLine: 'line-through',
  },
  method: {
    color: C.muted,
    fontFamily: FONT.medium,
    fontSize: 12,
  },
  payButton: {
    alignItems: 'center',
    backgroundColor: C.accent,
    borderRadius: 17,
    height: 34,
    justifyContent: 'center',
    minWidth: 96,
    paddingHorizontal: 16,
  },
  payText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 12.5,
  },
  hint: {
    color: C.muted,
    fontFamily: FONT.medium,
    fontSize: 11,
    marginTop: 8,
  },
  pressed: {
    opacity: 0.7,
  },

  emptyCard: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: C.grey,
    borderRadius: 20,
    borderStyle: 'dashed',
    borderWidth: 1,
    height: 96,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  emptyText: {
    color: C.muted,
    fontFamily: FONT.medium,
    fontSize: 13.5,
    letterSpacing: -0.2,
    textAlign: 'center',
  },
});
