import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Svg, { Path } from 'react-native-svg';

import { useTabBarOverlap } from '@/components/app-tabs';
import { FigmaIcon } from '@/components/common/FigmaIcon';
import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';
import {
  ActionSquare,
  ASPRAK_COLORS as C,
  ASPRAK_H_PADDING,
  EmptyNote,
  MetaItem,
  PagedList,
  StatusChip,
  type ChipTone,
} from '@/features/assistant/components/asprak-ui';
import { dayLabel } from '@/features/praktikan/components/attendance-history';
import DatePickerSheet from '@/features/praktikan/components/date-picker-sheet';
import FilterDropdown, { FilterChip, type FilterOption } from '@/features/praktikan/components/filter-dropdown';
import HistoryHeader from '@/features/praktikan/components/history-header';
import { BookIcon } from '@/features/praktikan/components/praktikan-home-icons';

import { useAuth } from '@/context/AuthContext';

import { wibDayKey } from '@/components/common/session-schedule';

import DateTimeField from '@/components/common/DateTimeField';
import Dropdown from '@/components/common/Dropdown';
import { courseKeyFromCode } from '@/features/academic/mappers';
import { findOverlappingSession, sessionOpenBlockReason } from '@/features/academic/session-timing';
import type { Jadwal } from '@/features/academic/types';
import {
  createSession,
  deleteSession,
  updateSession,
} from '@/features/academic/services/session-service';
import { useAssistantSessions } from '@/features/assistant/state/assistant-sessions-context';
import type { PracticumSession } from '@/features/assistant/types';
import { notifyScheduleChanged } from '@/features/notifications/services/notification-triggers';
import {
  combineDateAndTime,
  formatClock,
  formatSessionDate,
  formatSessionTimeRange,
  startOfDay,
  toClockTime,
} from '@/utils/session-time';

import { sheetStyles as S } from '@/components/common/sheet-styles';
import { useInTab } from '@/components/common/tab-screen';
import { FONT } from '@/constants/fonts';
import { withNotificationNote } from '@/features/notifications/utils/dispatch-message';
import { isAsprakRole } from '@/types/user';


// ==========================================
// FORM KOSONG
// ==========================================

interface SessionForm {
  classId: string;
  /** Nomor pertemuan (teks agar bisa dikosongkan saat mengetik). */
  pertemuanKe: string;
  /** Materi pertemuan ini. */
  moduleTitle: string;
  /** Ruangan pertemuan ini; bawaan dari kelas. */
  labId: string;
  sessionNote: string;
  /** Tanggal pertemuan (bagian jam diabaikan). */
  tanggal: Date;
  /** Tanggal jadwal reguler yang digantikan; tidak berubah saat tanggal sesi dipindah. */
  occurrenceDate: Date | null;
  /** Jam mulai & selesai (bagian tanggal diabaikan). */
  jamMulai: Date;
  jamSelesai: Date;
}

function clockOn(date: Date, hhmm: string): Date {
  const [hours, minutes] = hhmm.split(':').map(Number);
  const result = new Date(date);
  result.setHours(hours, minutes, 0, 0);
  return result;
}

/** Tanggal & jam bawaan dari jadwal tetap kelas: hari jadwal terdekat mulai hari ini. */
function timesFromJadwal(jadwal: Jadwal | null) {
  const today = startOfDay(new Date());
  if (!jadwal) {
    return { tanggal: today, occurrenceDate: null, jamMulai: clockOn(today, '07:00'), jamSelesai: clockOn(today, '09:00') };
  }
  const target = jadwal.hari % 7;
  const tanggal = new Date(today);
  tanggal.setDate(today.getDate() + ((target - today.getDay() + 7) % 7));
  return { tanggal, occurrenceDate: startOfDay(tanggal), jamMulai: clockOn(tanggal, jadwal.jamMulai), jamSelesai: clockOn(tanggal, jadwal.jamSelesai) };
}

function createEmptyForm(): SessionForm {
  return { classId: '', pertemuanKe: '', moduleTitle: '', labId: '', sessionNote: '', ...timesFromJadwal(null) };
}

type SessionActionType = 'delete' | 'open' | 'close';

type SessionIconName = 'plus';

// ==========================================
// KOMPONEN IKON SVG
// ==========================================

function SessionIcon({
  name,
  size = 20,
  color = '#000000',
}: {
  name: SessionIconName;
  size?: number;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {name === 'plus' && (
        <Path
          d="M12 5V19M5 12H19"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
        />
      )}
    </Svg>
  );
}


const ALL = 'all';
/** Jarak tombol halaman ke navbar melayang. */
const NAVBAR_GAP = 40;

const STATUS_OPTIONS: FilterOption[] = [
  { value: ALL, label: 'Semua Status' },
  { value: 'dibuka', label: 'Berlangsung' },
  { value: 'dijadwalkan', label: 'Belum Dibuka' },
  { value: 'ditutup', label: 'Selesai' },
];

const STATUS_RANK: Record<PracticumSession['status'], number> = { dibuka: 0, dijadwalkan: 1, ditutup: 2 };

/**
 * Urutan bawaan: sesi berlangsung dulu, lalu yang belum dibuka dari yang paling dekat,
 * lalu yang selesai dari yang paling baru.
 */
function compareSessions(a: PracticumSession, b: PracticumSession): number {
  const rank = STATUS_RANK[a.status] - STATUS_RANK[b.status];
  if (rank !== 0) return rank;
  const timeA = a.waktuMulai?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const timeB = b.waktuMulai?.getTime() ?? Number.MAX_SAFE_INTEGER;
  return a.status === 'ditutup' ? timeB - timeA : timeA - timeB;
}

/** Label isian form sesi: tanda * merah untuk wajib, "(Opsional)" abu-abu. */
function FieldLabel({ label, required = false, optional = false }: { label: string; required?: boolean; optional?: boolean }) {
  return (
    <Text style={S.label}>
      {label}
      {required ? <Text style={S.required}> *</Text> : null}
      {optional ? <Text style={ui.optional}> (Opsional)</Text> : null}
    </Text>
  );
}

/** Jeda agar modal edit selesai tertutup sebelum modal konfirmasi hapus dibuka (iOS). */
const MODAL_SWAP_DELAY = 350;

// ==========================================
// HALAMAN MANAJEMEN SESI
// ==========================================

/**
 * Sesi & Presensi Asprak (Figma "SESI & PRESENSI"): sesi semua kelas yang diampu dengan
 * filter status / kelas / tanggal. Kartu sesi belum dibuka bisa diketuk untuk diedit;
 * tombol orang membuka Detail Sesi (QR, kehadiran, izin), tombol putar/stop membuka atau
 * menutup sesi. Sesi baru dibuat lewat tombol Tambah Sesi di bawah filter.
 */
export default function AssistantSessionsScreen() {
  const inTab = useInTab();
  const insets = useSafeAreaInsets();
  const tabBarOverlap = useTabBarOverlap();
  const { profile, loading: authLoading } = useAuth();
  const {
    classes,
    classById,
    roomById,
    sessionRecords,
    sessions,
    loading,
    error: contextError,
    className,
    openSession,
    closeSession,
  } = useAssistantSessions();

  const rooms = useMemo(() => [...roomById.values()].sort((a, b) => a.nama.localeCompare(b.nama, 'id')), [roomById]);
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [classFilter, setClassFilter] = useState(ALL);
  const [dayFilter, setDayFilter] = useState(ALL);
  const [datePickerVisible, setDatePickerVisible] = useState(false);

  const [saving, setSaving] = useState(false);
  const [processingAction, setProcessingAction] = useState(false);

  // ERROR DAN NOTIFIKASI
  const [pageError, setPageError] = useState('');
  const [pageMessage, setPageMessage] = useState('');
  const [modalError, setModalError] = useState('');
  const [actionError, setActionError] = useState('');
  const error = pageError || contextError;

  // MODAL TAMBAH / EDIT
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<SessionForm>(createEmptyForm);

  // MODAL KONFIRMASI AKSI
  const [actionTarget, setActionTarget] = useState<{
    type: SessionActionType;
    item: PracticumSession;
  } | null>(null);

  /** Nomor pertemuan berikutnya yang belum dipakai di kelas. */
  function nextPertemuan(classId: string): number {
    const used = new Set(sessionRecords.filter((item) => item.classId === classId).map((item) => item.pertemuanKe));
    let next = 1;
    while (used.has(next)) next += 1;
    return next;
  }

  function formForClass(classId: string, keep?: Partial<SessionForm>): SessionForm {
    const kelas = classById.get(classId);
    return {
      classId,
      pertemuanKe: String(nextPertemuan(classId)),
      moduleTitle: '',
      labId: kelas?.labId ?? '',
      sessionNote: '',
      ...timesFromJadwal(kelas?.jadwal ?? null),
      ...keep,
    };
  }

  // ==========================================
  // FORM TAMBAH / EDIT SESI
  // ==========================================

  function openCreateModal() {
    setPageMessage('');
    if (classes.length === 0) {
      setPageError('Kamu belum ditugaskan ke kelas mana pun. Hubungi Aslab.');
      return;
    }
    setEditingId(null);
    setForm(formForClass(classes[0].id));
    setModalError('');
    setModalVisible(true);
  }

  function openEditModal(item: PracticumSession) {
    const record = sessionRecords.find((session) => session.id === item.id);
    if (!record || record.status !== 'dijadwalkan') {
      setPageMessage('Hanya sesi yang belum dibuka yang dapat diedit.');
      return;
    }
    const kelas = classById.get(record.classId);
    setEditingId(record.id);
    setForm({
      classId: record.classId,
      pertemuanKe: String(record.pertemuanKe || ''),
      moduleTitle: record.materi,
      labId: record.labId || kelas?.labId || '',
      sessionNote: record.catatan,
      ...(record.waktuMulai && record.waktuSelesai
        ? {
            tanggal: startOfDay(record.waktuMulai),
            occurrenceDate: record.occurrenceDate,
            jamMulai: record.waktuMulai,
            jamSelesai: record.waktuSelesai,
          }
        : timesFromJadwal(kelas?.jadwal ?? null)),
    });
    setModalError('');
    setModalVisible(true);
  }

  function closeModal() {
    if (saving) return;
    setModalVisible(false);
    setEditingId(null);
    setForm(createEmptyForm());
    setModalError('');
  }

  // ==========================================
  // MENYIMPAN SESI
  // ==========================================

  async function handleSave() {
    if (loading || contextError) {
      setModalError(contextError || 'Data sesi masih dimuat. Tunggu sampai selesai sebelum menyimpan jadwal.');
      return;
    }
    if (!profile?.uid) {
      setModalError('Identitas Asisten tidak ditemukan.');
      return;
    }
    if (!classById.has(form.classId)) {
      setModalError('Pilih kelas terlebih dahulu.');
      return;
    }
    const pertemuanKe = Number(form.pertemuanKe);
    if (!Number.isInteger(pertemuanKe) || pertemuanKe < 1 || pertemuanKe > 99) {
      setModalError('Nomor pertemuan harus 1–99.');
      return;
    }
    if (!form.moduleTitle.trim()) {
      setModalError('Isi materi pertemuan ini.');
      return;
    }
    if (!roomById.has(form.labId)) {
      setModalError('Pilih ruangan terlebih dahulu.');
      return;
    }

    const waktuMulai = combineDateAndTime(form.tanggal, toClockTime(form.jamMulai));
    const waktuSelesai = combineDateAndTime(form.tanggal, toClockTime(form.jamSelesai));
    if (!editingId && startOfDay(form.tanggal) < startOfDay(new Date())) {
      setModalError('Tanggal sesi tidak boleh sebelum hari ini.');
      return;
    }
    if (waktuSelesai <= waktuMulai) {
      setModalError('Jam selesai harus setelah jam mulai.');
      return;
    }

    // Cegah Asprak menjadwalkan dua sesi yang waktunya bertumpang tindih.
    // sessionRecords berisi sesi dari seluruh kelas yang sedang diampu Asprak.
    const conflict = findOverlappingSession(
      { waktuMulai, waktuSelesai },
      sessionRecords,
      editingId ?? undefined,
    );
    if (conflict) {
      const conflictMeeting = `Pertemuan ${conflict.pertemuanKe}${conflict.materi ? `: ${conflict.materi}` : ''}`;
      const conflictTime =
        conflict.waktuMulai && conflict.waktuSelesai
          ? formatSessionTimeRange(conflict.waktuMulai, conflict.waktuSelesai)
          : '';
      setModalError(
        `Jadwal bentrok dengan ${className(conflict.classId)} (${conflictMeeting}${conflictTime ? `, ${conflictTime}` : ''}). Satu Asprak tidak dapat bertugas pada dua sesi dengan waktu yang tumpang tindih.`,
      );
      return;
    }

    try {
      setSaving(true);
      setModalError('');
      setPageMessage('');

      if (editingId) {
        const { before, after } = await updateSession(editingId, {
          materi: form.moduleTitle,
          waktuMulai,
          waktuSelesai,
          catatan: form.sessionNote,
          labId: form.labId,
        });
        const changes: string[] = [];
        if (before.waktuMulai?.getTime() !== after.waktuMulai?.getTime() || before.waktuSelesai?.getTime() !== after.waktuSelesai?.getTime()) {
          changes.push(`waktu menjadi ${formatSessionTimeRange(waktuMulai, waktuSelesai)}`);
        }
        if (before.labId !== after.labId) changes.push(`ruangan menjadi ${roomById.get(after.labId)?.nama ?? after.labId}`);
        const notifyResult = changes.length
          ? await notifyScheduleChanged({ classIds: [after.classId], practicumName: className(after.classId), changes, sessionId: after.id })
          : null;
        setPageMessage(withNotificationNote('Sesi berhasil diperbarui.', notifyResult));
      } else {
        await createSession(
          { classId: form.classId, pertemuanKe, materi: form.moduleTitle, waktuMulai, waktuSelesai, occurrenceDate: form.occurrenceDate, catatan: form.sessionNote, labId: form.labId },
          profile.uid,
        );
        setPageMessage('Sesi berhasil ditambahkan.');
      }

      setModalVisible(false);
      setEditingId(null);
      setForm(createEmptyForm());
    } catch (firebaseError) {
      console.error('Gagal menyimpan sesi:', firebaseError);
      setModalError(firebaseError instanceof Error ? firebaseError.message : 'Sesi tidak berhasil disimpan.');
    } finally {
      setSaving(false);
    }
  }

  // ==========================================
  // MEMBUKA MODAL KONFIRMASI
  // ==========================================

  function openActionModal(type: SessionActionType, item: PracticumSession) {
    // Sesi hanya bisa dibuka di dalam jam sesinya.
    const blocked = type === 'open' ? sessionOpenBlockReason(item) : null;
    if (blocked) {
      Alert.alert('Sesi Belum Bisa Dibuka', blocked);
      return;
    }
    setActionError('');
    setActionTarget({ type, item });
  }

  function closeActionModal() {
    if (processingAction) return;
    setActionTarget(null);
    setActionError('');
  }

  // ==========================================
  // MENJALANKAN AKSI SESI
  // ==========================================

  async function handleSessionAction() {
    if (!actionTarget) return;
    const { type, item } = actionTarget;

    try {
      setProcessingAction(true);
      setActionError('');
      setPageMessage('');

      if (type === 'delete') {
        await deleteSession(item.id);
        setPageMessage('Sesi berhasil dihapus.');
      }
      if (type === 'open') {
        const notifyResult = await openSession(item.id);
        setPageMessage(withNotificationNote('Sesi praktikum berhasil dibuka.', notifyResult));
      }
      if (type === 'close') {
        await closeSession(item.id);
        setPageMessage('Sesi praktikum berhasil ditutup.');
      }
      setActionTarget(null);
    } catch (firebaseError) {
      console.error('Gagal menjalankan aksi sesi:', firebaseError);
      setActionError(firebaseError instanceof Error ? firebaseError.message : 'Terjadi kesalahan saat memproses sesi.');
    } finally {
      setProcessingAction(false);
    }
  }

  // ==========================================
  // DETAIL KONFIRMASI AKSI
  // ==========================================

  const actionTitle =
    actionTarget?.type === 'delete'
      ? 'Hapus Sesi?'
      : actionTarget?.type === 'open'
        ? 'Buka Sesi Praktikum?'
        : 'Tutup Sesi Praktikum?';

  const actionButtonText =
    actionTarget?.type === 'delete'
      ? 'Hapus'
      : actionTarget?.type === 'open'
        ? 'Buka Sesi'
        : 'Tutup Sesi';


  // ==========================================
  // FILTER & URUTAN DAFTAR
  // ==========================================

  /** Kunci mata kuliah ("PPK") dari kelas sebuah sesi. */
  const courseOf = useCallback(
    (classId: string | undefined) => {
      const kode = classId ? classById.get(classId)?.kode : undefined;
      return courseKeyFromCode(kode) ?? kode ?? '';
    },
    [classById],
  );

  const filtered = useMemo(() => {
    const list = sessions.filter(
      (item) =>
        (statusFilter === ALL || item.status === statusFilter) &&
        (classFilter === ALL || courseOf(item.classId) === classFilter) &&
        (dayFilter === ALL || (item.waktuMulai ? wibDayKey(item.waktuMulai) === dayFilter : false)),
    );
    return list.sort(compareSessions);
  }, [sessions, statusFilter, classFilter, dayFilter, courseOf]);

  // Tanggal yang punya sesi (mengikuti filter kelas & status) diberi titik di kalender.
  const markedDays = useMemo(() => {
    const days = new Set<string>();
    for (const item of sessions) {
      if (!item.waktuMulai) continue;
      if (statusFilter !== ALL && item.status !== statusFilter) continue;
      if (classFilter !== ALL && courseOf(item.classId) !== classFilter) continue;
      days.add(wibDayKey(item.waktuMulai));
    }
    return days;
  }, [sessions, statusFilter, classFilter, courseOf]);

  // Filter per mata kuliah ("PPK"), bukan per kelas ("PPK-D1").
  const classOptions = useMemo<FilterOption[]>(() => {
    const keys = [...new Set(classes.map((kelas) => courseKeyFromCode(kelas.kode) ?? kelas.kode))].sort((a, b) =>
      a.localeCompare(b, 'id'),
    );
    return [{ value: ALL, label: 'Semua Kelas' }, ...keys.map((key) => ({ value: key, label: key }))];
  }, [classes]);

  const isFiltered = statusFilter !== ALL || classFilter !== ALL || dayFilter !== ALL;

  function openDetail(item: PracticumSession) {
    router.push({ pathname: '/assistant/session/[sessionId]', params: { sessionId: item.id } });
  }

  const isLoading = authLoading || loading;

  // ==========================================
  // PEMERIKSAAN AKSES
  // ==========================================

  if (!authLoading && (!profile || !isAsprakRole(profile.role))) {
    return (
      <View style={[ui.page, ui.centered]}>
        <Text style={styles.emptyTitle}>Akses Ditolak</Text>
        <Text style={styles.mutedText}>Halaman ini hanya dapat diakses oleh Asisten.</Text>
      </View>
    );
  }

  // ==========================================
  // TAMPILAN UTAMA
  // ==========================================

  return (
    <View style={ui.page}>
      <StatusBar barStyle="dark-content" />
      <HistoryHeader
        title="Sesi & Presensi"
        art="rectangles"
        onBack={inTab ? undefined : () => router.back()}
      />

      <View style={ui.filters}>
        <FilterDropdown
          accessibilityLabel="Filter status sesi"
          icon={<FigmaIcon name="info" size={14} color={C.accent} />}
          label={statusFilter === ALL ? 'Status' : (STATUS_OPTIONS.find((option) => option.value === statusFilter)?.label ?? 'Status')}
          options={STATUS_OPTIONS}
          value={statusFilter}
          onChange={setStatusFilter}
        />
        <FilterDropdown
          accessibilityLabel="Filter kelas"
          icon={<BookIcon size={14} color={C.accent} />}
          label={classFilter === ALL ? 'Kelas' : classFilter}
          options={classOptions}
          value={classFilter}
          onChange={setClassFilter}
        />
        <FilterChip
          accessibilityLabel="Filter tanggal"
          icon={<FigmaIcon name="calendar" size={14} color={C.accent} />}
          label={dayFilter === ALL ? 'Tanggal' : dayLabel(dayFilter)}
          active={datePickerVisible}
          onPress={() => setDatePickerVisible(true)}
        />
      </View>

      <View style={ui.addRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tambah sesi"
          onPress={openCreateModal}
          style={({ pressed }) => [ui.addButton, pressed && ui.cardPressed]}
        >
          <SessionIcon name="plus" size={14} color="#FFFFFF" />
          <Text style={ui.addButtonText}>Tambah Sesi</Text>
        </Pressable>
      </View>

      {pageMessage || error ? (
        <View style={ui.banners}>
          {pageMessage ? (
            <View style={styles.successBox}>
              <Text style={styles.successText}>{pageMessage}</Text>
            </View>
          ) : null}
          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Isi berhenti di atas navbar melayang; halaman tidak digulir. */}
      <View style={[ui.body, { paddingBottom: (inTab ? tabBarOverlap : insets.bottom) + NAVBAR_GAP }]}>
        {isLoading ? (
          <EmptyNote text="Memuat data sesi..." />
        ) : (
          <PagedList
            items={filtered}
            keyOf={(item) => item.id}
            estimatedHeight={92}
            min={2}
            resetKey={`${statusFilter}|${classFilter}|${dayFilter}`}
            empty={
              isFiltered
                ? 'Tidak ada sesi yang cocok dengan filter'
                : classes.length === 0
                  ? 'Kamu belum ditugaskan ke kelas mana pun. Hubungi Aslab.'
                  : 'Belum ada sesi. Tekan Tambah Sesi untuk membuat sesi pertama.'
            }
            renderItem={(item, onLayout) => (
              <SessionCard
                item={item}
                onLayout={onLayout}
                onEdit={() => openEditModal(item)}
                onCheck={() => openDetail(item)}
                onOpen={() => openActionModal('open', item)}
                onClose={() => openActionModal('close', item)}
              />
            )}
          />
        )}
      </View>

      <DatePickerSheet
        visible={datePickerVisible}
        value={dayFilter === ALL ? null : dayFilter}
        todayKey={wibDayKey(new Date())}
        markedDays={markedDays}
        onClose={() => setDatePickerVisible(false)}
        onSelect={(dayKey) => {
          setDayFilter(dayKey ?? ALL);
          setDatePickerVisible(false);
        }}
      />

      {/* =====================================
          MODAL TAMBAH / EDIT SESI
      ===================================== */}

      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={closeModal} statusBarTranslucent>
        <KeyboardAvoidingView style={S.backdrop} behavior="padding">
          <Pressable style={StyleSheet.absoluteFill} onPress={closeModal} disabled={saving} />

          <View style={[S.sheet, ui.formSheet, { paddingBottom: insets.bottom + 22 }]}>
            <View style={S.handle} />

            <View style={ui.sheetHeader}>
              <Text style={[S.title, ui.sheetTitle]} accessibilityRole="header">
                {editingId ? 'Edit Sesi' : 'Tambah Sesi'}
              </Text>

              {/* HAPUS SESI (hanya saat edit) */}
              {editingId ? (
                <View style={ui.sheetHeaderSide}>
                  <ActionSquare
                    icon="deleteBold"
                    label="Hapus sesi"
                    color={C.red}
                    size={34}
                    round
                    disabled={saving}
                    onPress={() => {
                      const target = sessions.find((session) => session.id === editingId);
                      closeModal();
                      if (target) {
                        setTimeout(() => openActionModal('delete', target), MODAL_SWAP_DELAY);
                      }
                    }}
                  />
                </View>
              ) : null}
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={ui.formContent}
            >
              <FieldLabel label="Kelas" required />
              <Dropdown
                value={form.classId}
                options={classes.map((kelas) => ({
                  value: kelas.id,
                  label: className(kelas.id),
                  detail: `${kelas.kode} · ${roomById.get(kelas.labId)?.nama ?? '-'}`,
                }))}
                placeholder="Pilih kelas"
                accessibilityLabel="Pilih kelas"
                disabled={saving || Boolean(editingId)}
                onChange={(classId) => {
                  setForm((previous) => formForClass(classId, { moduleTitle: previous.moduleTitle, sessionNote: previous.sessionNote }));
                  setModalError('');
                }}
              />

              <FieldLabel label="Pertemuan Ke-" required />
              <TextInput
                style={ui.input}
                placeholder="1"
                placeholderTextColor={C.muted}
                keyboardType="number-pad"
                maxLength={2}
                value={form.pertemuanKe}
                onChangeText={(value) => {
                  setForm((previous) => ({ ...previous, pertemuanKe: value.replace(/[^0-9]/g, '') }));
                  setModalError('');
                }}
                editable={!saving && !editingId}
              />

              <FieldLabel label="Materi" required />
              <TextInput
                style={ui.input}
                placeholder="Contoh: Regresi Linear"
                placeholderTextColor={C.muted}
                value={form.moduleTitle}
                onChangeText={(value) => {
                  setForm((previous) => ({ ...previous, moduleTitle: value }));
                  setModalError('');
                }}
                editable={!saving}
              />

              <FieldLabel label="Ruangan" required />
              <Dropdown
                value={form.labId}
                options={rooms.map((room) => ({
                  value: room.id,
                  label: room.nama,
                  detail: `Radius ${room.radius} m`,
                }))}
                placeholder="Pilih ruangan"
                accessibilityLabel="Pilih ruangan"
                disabled={saving}
                onChange={(labId) => {
                  setForm((previous) => ({ ...previous, labId }));
                  setModalError('');
                }}
              />

              <FieldLabel label="Tanggal" required />
              <DateTimeField
                mode="date"
                value={form.tanggal}
                minimumDate={editingId ? undefined : startOfDay(new Date())}
                disabled={saving}
                accessibilityLabel="Tanggal pertemuan"
                onChange={(value) => {
                  setForm((previous) => ({ ...previous, tanggal: startOfDay(value) }));
                  setModalError('');
                }}
              />

              <View style={ui.timeRow}>
                <View style={ui.timeColumn}>
                  <FieldLabel label="Jam Mulai" required />
                  <DateTimeField
                    mode="time"
                    value={form.jamMulai}
                    disabled={saving}
                    accessibilityLabel="Jam mulai"
                    onChange={(value) => {
                      setForm((previous) => ({ ...previous, jamMulai: value }));
                      setModalError('');
                    }}
                  />
                </View>
                <View style={ui.timeColumn}>
                  <FieldLabel label="Jam Selesai" required />
                  <DateTimeField
                    mode="time"
                    value={form.jamSelesai}
                    disabled={saving}
                    accessibilityLabel="Jam selesai"
                    onChange={(value) => {
                      setForm((previous) => ({ ...previous, jamSelesai: value }));
                      setModalError('');
                    }}
                  />
                </View>
              </View>

              <FieldLabel label="Catatan" optional />
              <TextInput
                style={[ui.input, ui.inputMultiline]}
                placeholder="Contoh: Praktikan wajib membawa laptop."
                placeholderTextColor={C.muted}
                value={form.sessionNote}
                onChangeText={(value) => {
                  setForm((previous) => ({ ...previous, sessionNote: value }));
                  setModalError('');
                }}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                editable={!saving}
              />
            </ScrollView>

            {modalError ? (
              <View style={S.errorBox}>
                <Text style={S.error}>{modalError}</Text>
              </View>
            ) : null}

            <View style={S.actions}>
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={closeModal}
                style={({ pressed }) => [S.button, S.cancel, pressed && S.pressed]}
              >
                <Text style={S.cancelText}>Batal</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={handleSave}
                style={({ pressed }) => [S.button, S.confirm, saving && S.disabled, pressed && S.pressed]}
              >
                {saving ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={S.confirmText}>{editingId ? 'Simpan' : 'Simpan Sesi'}</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* =====================================
          MODAL KONFIRMASI AKSI SESI
      ===================================== */}

      <Modal visible={actionTarget !== null} transparent animationType="slide" onRequestClose={closeActionModal} statusBarTranslucent>
        <View style={S.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeActionModal} disabled={processingAction} />

          <View style={[S.sheet, { paddingBottom: insets.bottom + 22 }]}>
            <View style={S.handle} />
            <Text style={S.title} accessibilityRole="header">
              {actionTitle}
            </Text>

            {actionTarget ? (
              <View style={S.card}>
                <Text style={S.cardTitle} numberOfLines={1}>
                  {actionTarget.item.practicumName}
                </Text>
                <Text style={S.cardText} numberOfLines={1}>
                  {actionTarget.item.moduleTitle}
                </Text>
                <Text style={S.cardText} numberOfLines={1}>
                  {actionTarget.item.scheduleTime}
                </Text>
              </View>
            ) : null}

            {actionError ? (
              <View style={S.errorBox}>
                <Text style={S.error}>{actionError}</Text>
              </View>
            ) : null}

            <View style={S.actions}>
              <Pressable
                accessibilityRole="button"
                disabled={processingAction}
                onPress={closeActionModal}
                style={({ pressed }) => [S.button, S.cancel, pressed && S.pressed]}
              >
                <Text style={S.cancelText}>Batal</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={processingAction}
                onPress={handleSessionAction}
                style={({ pressed }) => [
                  S.button,
                  actionTarget?.type === 'open' ? S.confirm : S.danger,
                  processingAction && S.disabled,
                  pressed && S.pressed,
                ]}
              >
                {processingAction ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={S.confirmText}>{actionButtonText}</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

    </View>
  );
}

// ==========================================
// STYLE MANAJEMEN SESI
// ==========================================

const styles = StyleSheet.create({

  // NOTIFIKASI
  successBox: {
    backgroundColor: CARD_BG,
    borderColor: C.green,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },

  successText: {
    fontFamily: FONT.medium,
    color: C.green,
    fontSize: 12,
    lineHeight: 16,
  },

  errorBox: {
    backgroundColor: CARD_BG,
    borderColor: C.red,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },

  errorText: {
    fontFamily: FONT.medium,
    color: C.red,
    fontSize: 12,
    lineHeight: 16,
  },

  mutedText: {
    fontFamily: FONT.regular,
    color: '#5F5F66',
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },

  // KONDISI KOSONG

  emptyTitle: {
    fontFamily: FONT.extrabold,
    color: '#111014',
    fontSize: 16,
  },

});

// ==========================================
// KARTU SESI (Figma "SESI & PRESENSI")
// ==========================================

const SESSION_CHIP: Record<PracticumSession['status'], { label: string; tone: ChipTone }> = {
  dibuka: { label: 'BERLANGSUNG', tone: 'accent' },
  dijadwalkan: { label: 'BELUM DIBUKA', tone: 'outline' },
  ditutup: { label: 'SELESAI', tone: 'outline' },
};

function clock(date: Date): string {
  return formatClock(date).replace('.', ':');
}

function SessionCard({
  item,
  onLayout,
  onEdit,
  onCheck,
  onOpen,
  onClose,
}: {
  item: PracticumSession;
  onLayout: (event: LayoutChangeEvent) => void;
  /** Hanya untuk sesi yang belum dibuka. */
  onEdit: () => void;
  onCheck: () => void;
  onOpen: () => void;
  onClose: () => void;
}) {
  const chip = SESSION_CHIP[item.status];
  const timeText = item.waktuMulai
    ? item.waktuSelesai
      ? `${clock(item.waktuMulai)} - ${clock(item.waktuSelesai)} WIB`
      : `${clock(item.waktuMulai)} WIB`
    : item.scheduleTime;

  return (
    // Kartu tidak bisa ditekan; semua aksi lewat tombol (edit, cek presensi, buka/tutup).
    <View
      onLayout={onLayout}
      accessible={false}
      accessibilityLabel={`${item.practicumName}, ${item.moduleTitle}, ${chip.label.toLowerCase()}`}
      style={ui.card}
    >
      <View style={ui.cardText}>
        <Text style={ui.cardTitle} numberOfLines={1}>
          {item.practicumName}
        </Text>
        <Text style={ui.cardModule} numberOfLines={1}>
          {item.moduleTitle}
        </Text>
        <View style={ui.metaList}>
          <View style={ui.metaRow}>
            {item.waktuMulai ? <MetaItem icon="calendarBold" text={formatSessionDate(item.waktuMulai)} /> : null}
            <MetaItem icon="timeBold" text={timeText} />
          </View>
          <MetaItem icon="locationBold" text={item.classRoom} />
        </View>
      </View>

      <View style={ui.cardSide}>
        <StatusChip label={chip.label} tone={chip.tone} />
        <View style={ui.actions}>
          {item.status === 'dijadwalkan' ? <ActionSquare icon="editBold" label="Edit sesi" onPress={onEdit} /> : null}
          <ActionSquare icon="attendanceBold" label="Cek presensi" onPress={onCheck} />
          {item.status === 'dijadwalkan' ? <ActionSquare icon="playBold" label="Buka sesi" onPress={onOpen} /> : null}
          {item.status === 'dibuka' ? <ActionSquare icon="stopBold" label="Tutup sesi" onPress={onClose} /> : null}
        </View>
      </View>
    </View>
  );
}

const ui = StyleSheet.create({
  formSheet: {
    maxHeight: '92%',
  },
  sheetHeader: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetTitle: {
    paddingHorizontal: 48,
  },
  sheetHeaderSide: {
    position: 'absolute',
    right: 0,
  },
  formContent: {
    gap: 6,
    paddingBottom: 4,
  },
  input: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 11,
    borderWidth: 1,
    color: C.ink,
    fontFamily: FONT.medium,
    fontSize: 14,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  inputMultiline: {
    minHeight: 84,
  },
  optional: {
    color: C.muted,
    fontFamily: FONT.regular,
  },
  timeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  timeColumn: {
    flex: 1,
    gap: 6,
  },
  page: {
    backgroundColor: PAGE_BG,
    flex: 1,
  },
  centered: {
    alignItems: 'center',
    gap: 8,
    justifyContent: 'center',
    padding: 25,
  },
  filters: {
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'flex-end',
    marginTop: 14,
    paddingHorizontal: ASPRAK_H_PADDING,
  },
  addRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 8,
    paddingHorizontal: ASPRAK_H_PADDING,
  },
  // Ukuran sama dengan tombol filter (tinggi 34, radius 17).
  addButton: {
    alignItems: 'center',
    backgroundColor: C.accent,
    borderRadius: 17,
    flexDirection: 'row',
    gap: 5,
    height: 34,
    paddingHorizontal: 12,
  },
  addButtonText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 12.5,
    letterSpacing: -0.3,
  },
  banners: {
    gap: 8,
    marginTop: 12,
    paddingHorizontal: ASPRAK_H_PADDING,
  },
  body: {
    flex: 1,
    marginTop: 10,
    paddingHorizontal: ASPRAK_H_PADDING,
  },
  card: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    paddingBottom: 10,
    paddingLeft: 16,
    paddingRight: 10,
    paddingTop: 10,
  },
  cardPressed: {
    opacity: 0.75,
  },
  cardText: {
    flex: 1,
    paddingTop: 2,
  },
  cardTitle: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 14,
    letterSpacing: -0.3,
    lineHeight: 18,
  },
  cardModule: {
    color: C.accent,
    fontFamily: FONT.semibold,
    fontSize: 13,
    letterSpacing: -0.2,
    lineHeight: 16,
    marginTop: 2,
  },
  metaList: {
    gap: 4,
    marginTop: 8,
  },
  metaRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 10,
    rowGap: 4,
  },
  cardSide: {
    alignItems: 'flex-end',
    gap: 8,
    justifyContent: 'space-between',
  },
  actions: {
    flexDirection: 'row',
    gap: 6,
  },
});
