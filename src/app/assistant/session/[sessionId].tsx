import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import AssistantLeaveRequestsScreen from '@/app/assistant/leave-requests';
import AssistantHeader from '@/components/common/AssistantHeader';
import SegmentedTabs from '@/components/common/SegmentedTabs';
import SessionQrPanel from '@/features/attendance-qr/session-qr-panel';
import PersonIcon from '@/components/common/person-icon';
import { FONT } from '@/constants/fonts';
import { auth } from '@/lib/firebase';

import {
  correctSessionAttendance,
  type CorrectableAttendanceStatus,
  type SessionAttendanceRecap,
} from '@/features/assistant/services/attendance-service';

import {
  attendanceStatus,
  NO_EXCUSED,
  useExcusedBySession,
  useSessionAttendance,
  type AttendanceStatus,
} from '@/features/assistant/hooks/use-session-attendance';

import { useAssistantSessions } from '@/features/assistant/state/assistant-sessions-context';
import { formatMeetingTitle } from '@/features/praktikan/utils/format';

const STATUS_LABEL: Record<AttendanceStatus, string> = {
  hadir: 'Hadir',
  izin: 'Izin',
  tidak_hadir: 'Tidak Hadir',
};

/** Urutan daftar: yang hadir dulu, lalu izin, lalu tidak hadir. */
const STATUS_ORDER: Record<AttendanceStatus, number> = {
  hadir: 0,
  izin: 1,
  tidak_hadir: 2,
};

type Section = 'qr' | 'rekap' | 'izin';

const SECTIONS: { key: Section; label: string }[] = [
  { key: 'qr', label: 'QR Presensi' },
  { key: 'rekap', label: 'Rekap Kehadiran' },
  { key: 'izin', label: 'Pengajuan Izin' },
];

// ==========================================
// HALAMAN CEK PRESENSI SESI
// ==========================================

/** Cek Presensi: judul sesi di atas, lalu tab Rekap Kehadiran / Pengajuan Izin. */
export default function AssistantCheckAttendanceScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const { sessions } = useAssistantSessions();
  const session = sessions.find((item) => item.id === sessionId);
  // Sesi yang sedang dibuka langsung menampilkan QR presensi.
  const [section, setSection] = useState<Section>(session?.status === 'dibuka' ? 'qr' : 'rekap');

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="dark-content" />
      <AssistantHeader />

      {/* NAMA PRAKTIKUM & PERTEMUAN */}
      <View style={styles.top}>
        <View style={styles.heading}>
          <Text
            style={styles.title}
            accessibilityRole="header"
            numberOfLines={2}
          >
            {session ? session.practicumName : 'Cek Presensi'}
          </Text>

          {session ? (
            <Text style={styles.subtitle}>
              {formatMeetingTitle(session.moduleTitle)}
            </Text>
          ) : null}
        </View>

        <SegmentedTabs
          options={SECTIONS}
          value={section}
          onChange={setSection}
        />
      </View>

      <View style={styles.body}>
        {section === 'qr' ? (
          <SessionQrPanel sessionId={sessionId} status={session?.status ?? ''} />
        ) : section === 'rekap' ? (
          <AttendanceRecapList sessionId={sessionId} />
        ) : (
          <AssistantLeaveRequestsScreen sessionId={sessionId} />
        )}
      </View>
    </SafeAreaView>
  );
}

// ==========================================
// TAB REKAP KEHADIRAN
// ==========================================

function AttendanceRecapList({ sessionId }: { sessionId: string }) {
  const { sessions } = useAssistantSessions();
  const session = sessions.find((item) => item.id === sessionId);

  const { records, loading, error } = useSessionAttendance(
    sessionId,
    session?.classId,
  );

  const excusedBySession = useExcusedBySession([sessionId]);
  const excused = excusedBySession.get(sessionId) ?? NO_EXCUSED;

  // State modal koreksi presensi.
  const [correctionTarget, setCorrectionTarget] = useState<{
    record: SessionAttendanceRecap;
    targetStatus: CorrectableAttendanceStatus;
  } | null>(null);

  const [correctionReason, setCorrectionReason] = useState('');
  const [savingCorrection, setSavingCorrection] = useState(false);

  // Menggabungkan data peserta dengan status presensinya.
  const rows = records
    .map((record) => ({
      record,
      status: attendanceStatus(record, excused),
    }))
    .sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        a.record.nama.localeCompare(b.record.nama),
    );

  // ========================================
  // MEMBUKA MODAL KOREKSI
  // ========================================

  function openCorrectionModal(
    record: SessionAttendanceRecap,
    currentStatus: AttendanceStatus,
  ) {
    // Status izin harus melalui proses keputusan izin.
    if (currentStatus === 'izin') {
      return;
    }

    // Menentukan status tujuan berdasarkan status saat ini.
    const targetStatus: CorrectableAttendanceStatus =
      currentStatus === 'hadir'
        ? 'tidak_hadir'
        : 'hadir';

    setCorrectionReason('');

    setCorrectionTarget({
      record,
      targetStatus,
    });
  }

  // ========================================
  // MENYIMPAN KOREKSI PRESENSI
  // ========================================

  async function submitCorrection() {
    if (!correctionTarget) return;

    const currentUid = auth.currentUser?.uid;

    if (!currentUid) {
      Alert.alert(
        'Sesi login berakhir',
        'Silakan login kembali sebelum mengoreksi presensi.',
      );
      return;
    }

    const reason = correctionReason.trim();

    if (reason.length < 5 || reason.length > 300) {
      Alert.alert(
        'Alasan belum valid',
        'Alasan koreksi harus berisi 5–300 karakter.',
      );
      return;
    }

    setSavingCorrection(true);

    try {
      await correctSessionAttendance({
        sessionId,
        uid: correctionTarget.record.uid,
        nama: correctionTarget.record.nama,
        targetStatus: correctionTarget.targetStatus,
        correctedBy: currentUid,
        reason,
      });

      const updatedName = correctionTarget.record.nama;
      const updatedStatus = correctionTarget.targetStatus;

      setCorrectionTarget(null);
      setCorrectionReason('');

      Alert.alert(
        'Presensi berhasil diperbarui',
        `Status ${updatedName} berhasil diubah menjadi ${
          updatedStatus === 'hadir' ? 'Hadir' : 'Tidak Hadir'
        }.`,
      );
    } catch (correctionError) {
      const message =
        correctionError instanceof Error
          ? correctionError.message
          : 'Terjadi kesalahan saat mengoreksi presensi.';

      Alert.alert('Koreksi gagal', message);
    } finally {
      setSavingCorrection(false);
    }
  }

  return (
    <>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {!session ? (
          <View style={styles.stateCard}>
            <Text style={styles.stateTitle}>
              Sesi tidak ditemukan
            </Text>

            <Text style={styles.stateText}>
              Data sesi yang kamu cari tidak tersedia.
            </Text>
          </View>
        ) : loading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color="#111014" />

            <Text style={styles.stateText}>
              Memuat rekap kehadiran...
            </Text>
          </View>
        ) : error ? (
          <View style={styles.stateCard}>
            <Text style={[styles.stateText, styles.dangerText]}>
              {error}
            </Text>
          </View>
        ) : (
          <>
            {/* DAFTAR PESERTA */}
            {rows.length === 0 ? (
              <View style={styles.stateCard}>
                <Text style={styles.stateText}>
                  Belum ada peserta yang terdaftar di kelas ini.
                </Text>
              </View>
            ) : (
              <View style={styles.list}>
                {rows.map(({ record, status }) => (
                  <View key={record.uid} style={styles.row}>
                    <View style={styles.avatar}>
                      <PersonIcon size={18} color="#111014" />
                    </View>

                    <View style={styles.identity}>
                      <Text style={styles.name} numberOfLines={1}>
                        {record.nama}
                      </Text>

                      <Text style={styles.meta}>
                      {status === 'hadir'
                        ? `NIM ${record.nim || '-'}${
                            record.waktu ? ` | ${record.waktu}` : ''
                          }${record.isLate ? ' | Terlambat' : ''}`
                        : `NIM ${record.nim || '-'}`}
                    </Text>
                    </View>

                    {/* BADGE STATUS BISA DITEKAN UNTUK KOREKSI */}
                    {status !== 'izin' ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Ubah status kehadiran ${record.nama}`}
                        disabled={savingCorrection}
                        onPress={() =>
                          openCorrectionModal(record, status)
                        }
                        style={({ pressed }) => [
                          styles.badge,
                          badgeStyle[status],
                          pressed && styles.badgePressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            badgeTextStyle[status],
                          ]}
                        >
                          {STATUS_LABEL[status]}
                        </Text>
                      </Pressable>
                    ) : (
                      <View
                        style={[
                          styles.badge,
                          badgeStyle[status],
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            badgeTextStyle[status],
                          ]}
                        >
                          {STATUS_LABEL[status]}
                        </Text>
                      </View>
                    )}
                  </View>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* ================================== */}
      {/* MODAL KOREKSI PRESENSI */}
      {/* ================================== */}

      <Modal
        visible={correctionTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!savingCorrection) {
            setCorrectionTarget(null);
            setCorrectionReason('');
          }
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Koreksi Presensi
            </Text>

            <Text style={styles.modalDescription}>
              {correctionTarget
                ? `Ubah status ${correctionTarget.record.nama} menjadi ${
                    correctionTarget.targetStatus === 'hadir'
                      ? 'Hadir'
                      : 'Tidak Hadir'
                  }?`
                : ''}
            </Text>

            <Text style={styles.inputLabel}>
              Alasan koreksi
            </Text>

            <TextInput
              value={correctionReason}
              onChangeText={setCorrectionReason}
              editable={!savingCorrection}
              placeholder="Masukkan alasan koreksi presensi..."
              placeholderTextColor="#8E8E93"
              multiline
              maxLength={300}
              textAlignVertical="top"
              style={styles.reasonInput}
            />

            <Text style={styles.characterCount}>
              {correctionReason.trim().length}/300 karakter
            </Text>

            <View style={styles.modalActions}>
              <Pressable
                disabled={savingCorrection}
                onPress={() => {
                  setCorrectionTarget(null);
                  setCorrectionReason('');
                }}
                style={[
                  styles.modalButton,
                  styles.cancelButton,
                ]}
              >
                <Text style={styles.cancelButtonText}>
                  Batal
                </Text>
              </Pressable>

              <Pressable
                disabled={
                  savingCorrection ||
                  correctionReason.trim().length < 5
                }
                onPress={submitCorrection}
                style={[
                  styles.modalButton,
                  styles.confirmButton,
                  (
                    savingCorrection ||
                    correctionReason.trim().length < 5
                  ) && styles.disabledButton,
                ]}
              >
                <Text style={styles.confirmButtonText}>
                  {savingCorrection ? 'Menyimpan...' : 'Simpan'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

// ==========================================
// BADGE STYLE
// ==========================================

const badgeStyle = StyleSheet.create({
  hadir: {
    backgroundColor: '#F47321',
  },
  izin: {
    backgroundColor: '#111014',
  },
  tidak_hadir: {
    backgroundColor: '#E00000',
  },
});

const badgeTextStyle = StyleSheet.create({
  hadir: {
    color: '#FFFFFF',
  },
  izin: {
    color: '#FFFFFF',
  },
  tidak_hadir: {
    color: '#FFFFFF',
  },
});

// ==========================================
// STYLE HALAMAN
// ==========================================

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#FFFFFF',
    flex: 1,
  },
  top: {
    gap: 16,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  body: {
    flex: 1,
  },
  content: {
    gap: 20,
    paddingBottom: 40,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  heading: {
    gap: 4,
  },
  title: {
    fontFamily: FONT.extrabold,
    color: '#111014',
    fontSize: 28,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontFamily: FONT.bold,
    color: '#111014',
    fontSize: 15,
  },
  list: {
    gap: 10,
  },
  row: {
    alignItems: 'center',
    borderColor: '#8E8E93',
    borderRadius: 26,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 14,
  },
  avatar: {
    alignItems: 'center',
    borderColor: '#8E8E93',
    borderRadius: 20,
    borderWidth: 1,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  identity: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontFamily: FONT.bold,
    color: '#111014',
    fontSize: 14,
  },
  meta: {
    fontFamily: FONT.regular,
    color: '#5F5F66',
    fontSize: 12,
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  badgePressed: {
    opacity: 0.7,
    transform: [{ scale: 0.96 }],
  },
  badgeText: {
    fontFamily: FONT.bold,
    fontSize: 11,
  },
  stateCard: {
    alignItems: 'center',
    borderColor: '#8E8E93',
    borderRadius: 20,
    borderWidth: 1,
    gap: 6,
    padding: 20,
  },
  stateTitle: {
    fontFamily: FONT.extrabold,
    color: '#111014',
    fontSize: 16,
  },
  stateText: {
    fontFamily: FONT.regular,
    color: '#5F5F66',
    fontSize: 13,
    textAlign: 'center',
  },
  dangerText: {
    color: '#E00000',
  },
  loadingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },

  // MODAL KOREKSI
  modalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    gap: 10,
    maxWidth: 440,
    padding: 20,
    width: '100%',
  },
  modalTitle: {
    color: '#111014',
    fontFamily: FONT.extrabold,
    fontSize: 19,
  },
  modalDescription: {
    color: '#5F5F66',
    fontFamily: FONT.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  inputLabel: {
    color: '#111014',
    fontFamily: FONT.semibold,
    fontSize: 12,
    marginTop: 6,
  },
  reasonInput: {
    borderColor: '#D4D4D8',
    borderRadius: 12,
    borderWidth: 1,
    color: '#111014',
    fontFamily: FONT.regular,
    fontSize: 13,
    minHeight: 92,
    padding: 12,
  },
  characterCount: {
    alignSelf: 'flex-end',
    color: '#71717A',
    fontFamily: FONT.regular,
    fontSize: 10,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'flex-end',
    marginTop: 8,
  },
  modalButton: {
    alignItems: 'center',
    borderRadius: 12,
    justifyContent: 'center',
    minHeight: 42,
    paddingHorizontal: 14,
  },
  cancelButton: {
    backgroundColor: '#F4F4F5',
  },
  cancelButtonText: {
    color: '#333238',
    fontFamily: FONT.semibold,
    fontSize: 12,
  },
  confirmButton: {
    backgroundColor: '#111014',
  },
  confirmButtonText: {
    color: '#FFFFFF',
    fontFamily: FONT.semibold,
    fontSize: 12,
  },
  disabledButton: {
    opacity: 0.45,
  },
});