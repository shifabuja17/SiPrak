import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { FigmaIcon, type FigmaIconName } from '@/components/common/FigmaIcon';
import { BORDER_COLOR, CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { useAuth } from '@/context/AuthContext';
import {
  reviewLeaveRequest,
  subscribeLeaveRequestsBySessionIds,
  type LeaveRequestRecord,
} from '@/features/assistant/services/leave-service';
import { withNotificationNote } from '@/features/notifications/utils/dispatch-message';

import { ActionSquare, ASPRAK_COLORS as C, EmptyNote, PagedList, StatusChip } from './asprak-ui';

type Decision = 'diterima' | 'ditolak';

/** Jarak badge status ke tepi atas dan tepi kanan kartu (sama). */
const BADGE_INSET = 14;

/** "13:50:49 WIB" */
function submittedTime(date: Date | null): string {
  if (!date) return '-';
  const time = date
    .toLocaleTimeString('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
    .replace(/\./g, ':');
  return `${time} WIB`;
}

/**
 * Tab Pengajuan Izin di Detail Sesi (Figma "DETAIL SESI - PENGAJUAN IZIN"): pengajuan izin
 * sesi ini, yang menunggu di atas. Tombol merah/hijau menolak/menerima setelah konfirmasi;
 * pengajuan yang sudah diputuskan menampilkan chip DITERIMA / DITOLAK.
 */
export default function SessionLeavePanel({
  sessionId,
  nimByUid,
}: {
  sessionId: string;
  /** NIM dari daftar peserta kelas (pengajuan izin tidak menyimpan NIM). */
  nimByUid: ReadonlyMap<string, string | null>;
}) {
  const { profile } = useAuth();
  const [requests, setRequests] = useState<LeaveRequestRecord[] | null>(null);
  const [error, setError] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);

  // sessionId tetap selama panel tampil (Detail Sesi satu sesi), jadi tidak perlu reset state.
  useEffect(() => {
    return subscribeLeaveRequestsBySessionIds(
      [sessionId],
      setRequests,
      (err) => {
        console.error('Gagal mengambil pengajuan izin:', err);
        setError('Pengajuan izin tidak dapat dimuat.');
        setRequests([]);
      },
    );
  }, [sessionId]);

  const sorted = useMemo(
    () =>
      [...(requests ?? [])].sort(
        (a, b) =>
          Number(b.status === 'menunggu') - Number(a.status === 'menunggu') ||
          (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0),
      ),
    [requests],
  );

  async function decide(request: LeaveRequestRecord, status: Decision) {
    const uid = profile?.uid;
    if (!uid) {
      Alert.alert('Sesi login berakhir', 'Silakan login kembali.');
      return;
    }
    setProcessingId(request.id);
    try {
      const notifyResult = await reviewLeaveRequest(request.id, status, uid);
      Alert.alert(
        status === 'diterima' ? 'Izin Diterima' : 'Izin Ditolak',
        withNotificationNote(
          status === 'diterima' ? 'Pengajuan izin berhasil diterima.' : 'Pengajuan izin berhasil ditolak.',
          notifyResult,
        ),
      );
    } catch (err) {
      Alert.alert('Gagal Memproses Izin', err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses pengajuan.');
    } finally {
      setProcessingId(null);
    }
  }

  function confirm(request: LeaveRequestRecord, status: Decision) {
    const accept = status === 'diterima';
    Alert.alert(
      accept ? 'Terima Pengajuan Izin?' : 'Tolak Pengajuan Izin?',
      request.nama,
      [
        { text: 'Batal', style: 'cancel' },
        { text: accept ? 'Terima' : 'Tolak', style: accept ? 'default' : 'destructive', onPress: () => void decide(request, status) },
      ],
    );
  }

  if (requests === null) return <EmptyNote text="Memuat pengajuan izin..." />;

  return (
    <PagedList
      items={sorted}
      keyOf={(item) => item.id}
      estimatedHeight={132}
      min={1}
      empty={error || 'Belum ada pengajuan izin untuk sesi ini'}
      renderItem={(item, onLayout) => (
        <LeaveCard
          request={item}
          nim={nimByUid.get(item.uid) ?? null}
          processing={processingId === item.id}
          disabled={processingId !== null}
          onLayout={onLayout}
          onDecide={(status) => confirm(item, status)}
        />
      )}
    />
  );
}

function LeaveCard({
  request,
  nim,
  processing,
  disabled,
  onLayout,
  onDecide,
}: {
  request: LeaveRequestRecord;
  nim: string | null;
  processing: boolean;
  disabled: boolean;
  onLayout: (event: LayoutChangeEvent) => void;
  onDecide: (status: Decision) => void;
}) {
  const pending = request.status === 'menunggu';
  return (
    <View style={styles.card} onLayout={onLayout}>
      <View style={styles.identity}>
        <View style={styles.avatar}>
          <FigmaIcon name="profile" size={24} color={C.grey} />
        </View>
        <View style={[styles.identityText, !pending && styles.identityWithBadge]}>
          <Text style={styles.name} numberOfLines={1}>
            {request.nama}
          </Text>
          <Text style={styles.nim} numberOfLines={1}>
            NIM: {nim || '-'}
          </Text>
        </View>
      </View>

      {/* Badge di pojok kanan atas: jarak ke atas = jarak ke kanan. */}
      {!pending ? (
        <View style={styles.badge}>
          <StatusChip
            label={request.status === 'diterima' ? 'DITERIMA' : 'DITOLAK'}
            tone={request.status === 'diterima' ? 'green' : 'red'}
          />
        </View>
      ) : null}

      <View style={styles.bottom}>
        <View style={styles.lines}>
          <Line icon="permitBold" text={`Alasan Izin: ${request.alasan}`} multiline />
          <Line icon="aiBold" text={`Kategori AI: ${request.kategoriAI || 'Tidak tersedia'}`} />
          <Line icon="timeBold" text={`Diajukan pada: ${submittedTime(request.createdAt)}`} />
        </View>
        {pending ? (
          processing ? (
            <ActivityIndicator color={C.accent} style={styles.spinner} />
          ) : (
            <View style={styles.actions}>
              <ActionSquare
                icon="declineBold"
                label={`Tolak izin ${request.nama}`}
                color={C.red}
                disabled={disabled}
                onPress={() => onDecide('ditolak')}
              />
              <ActionSquare
                icon="acceptBold"
                label={`Terima izin ${request.nama}`}
                color={C.green}
                disabled={disabled}
                onPress={() => onDecide('diterima')}
              />
            </View>
          )
        ) : null}
      </View>
    </View>
  );
}

function Line({ icon, text, multiline = false }: { icon: FigmaIconName; text: string; multiline?: boolean }) {
  return (
    <View style={styles.line}>
      <View style={styles.lineIcon}>
        <FigmaIcon name={icon} size={14} color={C.ink} />
      </View>
      <Text style={styles.lineText} numberOfLines={multiline ? 3 : 1}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 22,
    borderWidth: 1,
    gap: 10,
    padding: 10,
    paddingBottom: 14,
  },
  identity: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: C.white,
    borderColor: C.grey,
    borderWidth: 1,
    borderRadius: 13,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  identityText: {
    flex: 1,
  },
  identityWithBadge: {
    paddingRight: 78,
  },
  badge: {
    position: 'absolute',
    right: BADGE_INSET,
    top: BADGE_INSET,
  },
  name: {
    color: C.ink,
    fontFamily: FONT.semibold,
    fontSize: 14,
    letterSpacing: -0.4,
    lineHeight: 18,
  },
  nim: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 12,
    letterSpacing: -0.2,
    lineHeight: 15,
  },
  bottom: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: 10,
  },
  lines: {
    flex: 1,
    gap: 5,
    paddingLeft: 6,
  },
  line: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 7,
  },
  lineIcon: {
    marginTop: 1,
  },
  lineText: {
    color: C.ink,
    flex: 1,
    fontFamily: FONT.medium,
    fontSize: 12,
    letterSpacing: -0.3,
    lineHeight: 15,
  },
  actions: {
    flexDirection: 'row',
    gap: 6,
  },
  spinner: {
    height: 42,
    width: 90,
  },
});
