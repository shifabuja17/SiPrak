import { router } from 'expo-router';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import ConfirmModal from '@/components/common/ConfirmModal';
import Dropdown from '@/components/common/Dropdown';
import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { useAcademicCatalog } from '@/features/academic/hooks/use-academic-catalog';
import { currentPeriode } from '@/features/academic/mappers';
import { createClassesBulk } from '@/features/academic/services/class-service';
import {
  BULK_MAX_ROWS,
  BulkReviewList,
  CLASS_BULK_REQUIRED_HEADERS,
  CLASS_TEMPLATE_DEFINITION,
  acceptAllValidRows,
  createClassBulkSchema,
  denyAllRows,
  downloadClassTemplate,
  parseBulkFile,
  pickBulkDocument,
  summarizeBulkRows,
  toggleBulkRowStatus,
  updateRowAndRevalidate,
  validateBulkRows,
  type BulkClassItem,
  type BulkFileFormat,
  type BulkParsedRow,
  type BulkReviewRow,
} from '@/features/bulk';
import { ASPRAK_COLORS as C, ASPRAK_H_PADDING } from '@/features/assistant/components/asprak-ui';
import HistoryHeader from '@/features/praktikan/components/history-header';
import { showTemplateDownloadNotification } from '@/features/bulk/download-notification';

function errorText(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Bulk Insert Kelas (Aslab): pilih periode & mata kuliah, unduh template, unggah CSV/XLSX,
 * periksa baris, lalu simpan sekaligus. Gaya mengikuti halaman Manajemen.
 */
export default function ClassBulkInsertScreen() {
  const insets = useSafeAreaInsets();
  const catalog = useAcademicCatalog();
  const [periode, setPeriode] = useState(currentPeriode());
  const [mkId, setMkId] = useState('');
  const [downloading, setDownloading] = useState<BulkFileFormat | null>(null);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [fileName, setFileName] = useState('');
  const [parsedRows, setParsedRows] = useState<BulkParsedRow[]>([]);
  const [reviewRows, setReviewRows] = useState<BulkReviewRow<BulkClassItem>[]>([]);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [saving, setSaving] = useState(false);

  const mk = catalog.mataKuliahById.get(mkId);
  const cleanPeriode = periode.trim();
  const summary = useMemo(() => summarizeBulkRows(reviewRows), [reviewRows]);

  const roomOptions = useMemo(() => catalog.rooms.map((room) => ({ id: room.id, nama: room.nama })), [catalog.rooms]);
  const existingKodes = useMemo(
    () => new Set(catalog.classes.filter((item) => item.periode === cleanPeriode).map((item) => item.kode.toUpperCase())),
    [catalog.classes, cleanPeriode],
  );

  const buildSchema = useCallback(() => {
    if (!cleanPeriode) throw new Error('Isi periode terlebih dahulu.');
    if (!mk) throw new Error('Pilih mata kuliah terlebih dahulu.');
    return createClassBulkSchema(mk.singkatan, roomOptions);
  }, [cleanPeriode, mk, roomOptions]);

  async function revalidate(rows: BulkParsedRow[], previous?: BulkReviewRow<BulkClassItem>[]) {
    setReviewRows(await validateBulkRows(rows, buildSchema(), existingKodes, previous));
  }

  async function changeMataKuliah(value: string) {
    setMkId(value);
    setError('');
    if (parsedRows.length === 0) return;
    const next = catalog.mataKuliahById.get(value);
    if (!next) return;
    try {
      setReviewRows(await validateBulkRows(parsedRows, createClassBulkSchema(next.singkatan, roomOptions), existingKodes, reviewRows));
    } catch (err) {
      setError(errorText(err, 'Gagal memvalidasi ulang.'));
    }
  }

  async function download(format: BulkFileFormat) {
    setDownloading(format);
    setError('');
    setNotice('');
    try {
      const result = await downloadClassTemplate(format);
      if (result.destination === 'downloads') {
        setNotice(`Download selesai! Template "${result.fileName}" berhasil disimpan di folder Downloads.`);
        if (result.uri) {
          await showTemplateDownloadNotification(result.fileName, result.uri, result.format);
        }
      } else if (result.destination === 'browser') {
        setNotice(`Template "${result.fileName}" berhasil diunduh.`);
      } else {
        setNotice(`Template "${result.fileName}" siap disimpan. Pilih "Simpan ke File" pada menu yang muncul.`);
      }
    } catch (err) {
      setError(errorText(err, 'Gagal menyiapkan template.'));
    } finally {
      setDownloading(null);
    }
  }

  async function upload() {
    setError('');
    setNotice('');
    setUploading(true);
    try {
      buildSchema();
      const picked = await pickBulkDocument();
      if (!picked) return;
      const parsed = await parseBulkFile(picked, {
        requiredHeaders: CLASS_BULK_REQUIRED_HEADERS,
        expectedHeaders: CLASS_TEMPLATE_DEFINITION.headers,
        maxRows: BULK_MAX_ROWS,
      });
      setFileName(`${parsed.fileName} · ${parsed.totalRows} baris`);
      setParsedRows(parsed.rows);
      await revalidate(parsed.rows);
      setNotice(`Memuat ${parsed.totalRows} baris. Periksa sebelum menyimpan.`);
    } catch (err) {
      setError(errorText(err, 'Gagal membaca file.'));
    } finally {
      setUploading(false);
    }
  }

  async function editRow(rowId: string, raw: Record<string, string>) {
    const next = await updateRowAndRevalidate(reviewRows, rowId, raw, buildSchema(), existingKodes);
    setReviewRows(next);
    setParsedRows(next.map((item) => ({ rowIndex: item.rowIndex, raw: item.raw })));
  }

  async function save() {
    setConfirmVisible(false);
    if (!mk) return;
    const accepted = reviewRows.filter((row) => row.status === 'accepted' && row.errors.length === 0 && row.data);
    setSaving(true);
    setError('');
    try {
      const ids = await createClassesBulk(
        accepted.map((row) => ({
          periode: cleanPeriode,
          mataKuliahId: mk.kode,
          kelas: row.data!.kelas,
          singkatan: mk.singkatan,
          labId: row.data!.labId,
          jadwal: row.data!.jadwal,
        })),
      );
      setParsedRows([]);
      setReviewRows([]);
      setFileName('');
      setNotice(`${ids.length} kelas ${mk.nama} berhasil dibuat untuk periode ${cleanPeriode}.`);
    } catch (err) {
      setError(errorText(err, 'Gagal menyimpan kelas.'));
    } finally {
      setSaving(false);
    }
  }

  const header = (
    <View style={styles.stack}>
      <Section number={1} title="Periode & Mata Kuliah">
        <Text style={styles.label}>
          Periode <Text style={styles.required}>*</Text>
        </Text>
        <TextInput
          value={periode}
          onChangeText={setPeriode}
          placeholder="2026/2027-Ganjil"
          placeholderTextColor={C.muted}
          editable={!saving && !uploading}
          style={styles.input}
        />
        <Text style={styles.label}>
          Mata Kuliah <Text style={styles.required}>*</Text>
        </Text>
        <Dropdown
          value={mkId}
          onChange={(value) => void changeMataKuliah(value)}
          placeholder="Pilih mata kuliah"
          options={catalog.mataKuliah.map((item) => ({
            value: item.kode,
            label: item.nama,
            detail: `${item.kode} · kode kelas ${item.singkatan || '?'}-…`,
          }))}
        />
        {catalog.rooms.length === 0 && !catalog.loading ? (
          <Text style={styles.warn}>Belum ada ruangan. Tambahkan ruangan dulu di tab Ruangan.</Text>
        ) : null}
      </Section>

      <Section number={2} title="Template & File">
        <View style={styles.row}>
          <PillBtn
            label="Template .xlsx"
            outline
            loading={downloading === 'xlsx'}
            disabled={downloading !== null}
            onPress={() => void download('xlsx')}
          />
          <PillBtn
            label="Template .csv"
            outline
            loading={downloading === 'csv'}
            disabled={downloading !== null}
            onPress={() => void download('csv')}
          />
        </View>
        <PillBtn
          label={fileName ? 'Unggah File Baru' : 'Unggah CSV / XLSX'}
          loading={uploading}
          disabled={saving}
          onPress={() => void upload()}
        />
        {fileName ? <Text style={styles.fileName}>{fileName}</Text> : null}
      </Section>

      {notice ? <Banner text={notice} color={C.green} /> : null}
      {error || catalog.error ? <Banner text={error || catalog.error} color={C.red} /> : null}

      {reviewRows.length > 0 ? <Text style={styles.reviewTitle}>Periksa Baris</Text> : null}
    </View>
  );

  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <HistoryHeader title="Bulk Insert Kelas" art="rectangles" onBack={() => router.back()} />

      {reviewRows.length === 0 ? (
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {header}
        </ScrollView>
      ) : (
        <View style={styles.flex}>
          <View style={styles.list}>
            <BulkReviewList
              rows={reviewRows}
              fields={buildSchema().fields}
              summary={summary}
              headerExtra={header}
              onToggleRowStatus={(rowId) => {
                const result = toggleBulkRowStatus(reviewRows, rowId);
                if (result.changed) setReviewRows(result.rows);
                return { rejectedReason: result.rejectedReason };
              }}
              onEditRow={editRow}
              onAcceptAllValid={() => setReviewRows((rows) => acceptAllValidRows(rows))}
              onDenyAll={() => setReviewRows((rows) => denyAllRows(rows))}
            />
          </View>
          <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
            <View style={styles.bottomInfo}>
              <Text style={styles.bottomLabel} numberOfLines={1}>
                {mk ? `${mk.singkatan} · ${cleanPeriode}` : '-'}
              </Text>
              <Text style={styles.bottomCount}>
                {summary.accepted} diterima · {summary.denied} ditolak
              </Text>
            </View>
            <PillBtn
              label={`Simpan ${summary.accepted} Kelas`}
              loading={saving}
              disabled={summary.accepted === 0 || !mk || saving}
              onPress={() => setConfirmVisible(true)}
            />
          </View>
        </View>
      )}
      <ConfirmModal
        visible={confirmVisible}
        title="Simpan Kelas?"
        message={`${summary.accepted} kelas ${mk?.nama ?? ''} periode ${cleanPeriode} akan dibuat.`}
        confirmText="Ya, Simpan"
        cancelText="Periksa Lagi"
        onConfirm={() => void save()}
        onCancel={() => setConfirmVisible(false)}
      />
    </View>
  );
}

/** Kartu putih bernomor untuk tiap langkah. */
function Section({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <View style={styles.stepBadge}>
          <Text style={styles.stepText}>{number}</Text>
        </View>
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

/** Tombol pil oranye penuh atau bergaris oranye. */
function PillBtn({
  label,
  onPress,
  outline = false,
  loading = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  outline?: boolean;
  loading?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        outline ? styles.pillOutline : styles.pillFilled,
        (disabled || loading) && styles.dim,
        pressed && styles.pressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={outline ? C.accent : C.white} />
      ) : (
        <Text style={[styles.pillText, outline && styles.pillTextOutline]} numberOfLines={1}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

function Banner({ text, color }: { text: string; color: string }) {
  return (
    <View style={[styles.banner, { borderColor: color }]}>
      <Text style={[styles.bannerText, { color }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: PAGE_BG, flex: 1 },
  flex: { flex: 1 },
  scroll: { paddingHorizontal: ASPRAK_H_PADDING, paddingTop: 20 },
  list: { flex: 1, paddingHorizontal: ASPRAK_H_PADDING, paddingTop: 20 },
  stack: { gap: 12 },
  section: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 18,
    borderWidth: 1,
    gap: 10,
    padding: 16,
  },
  sectionHeader: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  stepBadge: {
    alignItems: 'center',
    backgroundColor: C.accent,
    borderRadius: 12,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
  stepText: { color: C.white, fontFamily: FONT.bold, fontSize: 12.5 },
  sectionTitle: { color: C.ink, fontFamily: FONT.bold, fontSize: 16, letterSpacing: -0.5 },
  label: { color: C.ink, fontFamily: FONT.semibold, fontSize: 13 },
  required: { color: C.red },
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
  },
  warn: { color: C.red, fontFamily: FONT.semibold, fontSize: 12 },
  row: { flexDirection: 'row', gap: 8 },
  pill: {
    alignItems: 'center',
    borderRadius: 20,
    flex: 1,
    height: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  pillFilled: { backgroundColor: C.accent },
  pillOutline: { backgroundColor: CARD_BG, borderColor: C.accent, borderWidth: 1 },
  pillText: { color: C.white, fontFamily: FONT.semibold, fontSize: 13.5, letterSpacing: -0.3 },
  pillTextOutline: { color: C.accent },
  dim: { opacity: 0.5 },
  pressed: { opacity: 0.72 },
  fileName: { color: C.muted, fontFamily: FONT.medium, fontSize: 12.5 },
  banner: { backgroundColor: CARD_BG, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10 },
  bannerText: { fontFamily: FONT.medium, fontSize: 12, lineHeight: 16 },
  reviewTitle: { color: C.ink, fontFamily: FONT.bold, fontSize: 20, letterSpacing: -0.8, marginTop: 6 },
  bottomBar: {
    backgroundColor: CARD_BG,
    borderTopColor: BORDER_COLOR,
    borderTopWidth: 1,
    gap: 8,
    paddingHorizontal: ASPRAK_H_PADDING,
    paddingTop: 12,
  },
  bottomInfo: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  bottomLabel: { color: C.ink, flexShrink: 1, fontFamily: FONT.bold, fontSize: 13 },
  bottomCount: { color: C.muted, fontFamily: FONT.medium, fontSize: 12 },
});
