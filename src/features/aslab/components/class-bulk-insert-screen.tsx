import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import ConfirmModal from '@/components/common/ConfirmModal';
import Dropdown from '@/components/common/Dropdown';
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
import { BackLink, Chip, PillButton, ScreenTitle, SoftCard, UI } from '@/features/praktikan/ui/praktikan-ui';

function errorText(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Bulk insert kelas untuk satu mata kuliah & periode (Aslab). */
export default function ClassBulkInsertScreen() {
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
    try {
      const result = await downloadClassTemplate(format);
      setNotice(`Template "${result.fileName}" siap dibagikan atau disimpan.`);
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
      <BackLink label="Kembali" onPress={() => router.back()} />
      <ScreenTitle title="Bulk Insert Kelas" subtitle="Buat banyak kelas sekaligus untuk satu mata kuliah dalam satu periode." />

      <SoftCard style={styles.step}>
        <View style={styles.stepHeader}>
          <Chip label="LANGKAH 1" tone="dark" />
          <Text style={styles.stepTitle}>Periode & Mata Kuliah</Text>
        </View>
        <Text style={styles.label}>Periode *</Text>
        <TextInput
          value={periode}
          onChangeText={setPeriode}
          placeholder="2026/2027-Ganjil"
          placeholderTextColor={UI.border}
          editable={!saving && !uploading}
          style={styles.input}
        />
        <Text style={styles.label}>Mata Kuliah *</Text>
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
      </SoftCard>

      <SoftCard style={styles.step}>
        <View style={styles.stepHeader}>
          <Chip label="LANGKAH 2" tone="dark" />
          <Text style={styles.stepTitle}>Template & Unggah File</Text>
        </View>
        <Text style={styles.desc}>
          Kolom: kelas, ruangan (nama ruangan), hari, jamMulai, jamSelesai. Jadwal boleh dikosongkan. Maksimal {BULK_MAX_ROWS} baris.
        </Text>
        <View style={styles.row}>
          <PillButton label="Template .xlsx" variant="outline" loading={downloading === 'xlsx'} disabled={downloading !== null} onPress={() => void download('xlsx')} style={styles.half} />
          <PillButton label="Template .csv" variant="outline" loading={downloading === 'csv'} disabled={downloading !== null} onPress={() => void download('csv')} style={styles.half} />
        </View>
        <PillButton label={fileName ? 'Unggah File Baru' : 'Unggah File CSV/XLSX'} variant="dark" loading={uploading} disabled={saving} onPress={() => void upload()} />
        {fileName ? <Text style={styles.desc}>{fileName}</Text> : null}
        {notice ? (
          <View style={styles.success}>
            <Text style={styles.successText}>{notice}</Text>
          </View>
        ) : null}
        {error || catalog.error ? (
          <View style={styles.error}>
            <Text style={styles.errorText}>{error || catalog.error}</Text>
          </View>
        ) : null}
      </SoftCard>

      {reviewRows.length > 0 ? (
        <View style={styles.stepHeader}>
          <Chip label="LANGKAH 3" tone="accent" />
          <Text style={styles.stepTitle}>Review & Validasi</Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="dark-content" />
      {reviewRows.length === 0 ? (
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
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
          <View style={styles.bottomBar}>
            <View style={styles.bottomInfo}>
              <Text style={styles.bottomLabel}>{mk ? `${mk.singkatan} · ${cleanPeriode}` : '-'}</Text>
              <Text style={styles.bottomCount}>
                {summary.accepted} diterima • {summary.denied} ditolak
              </Text>
            </View>
            <PillButton
              label={`Simpan ${summary.accepted} Kelas`}
              variant="accent"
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
        message={`${summary.accepted} kelas ${mk?.nama ?? ''} periode ${cleanPeriode} akan dibuat sekaligus. Bila satu gagal, semuanya dibatalkan.`}
        confirmText="Ya, Simpan"
        cancelText="Periksa Lagi"
        onConfirm={() => void save()}
        onCancel={() => setConfirmVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: UI.page, flex: 1 },
  flex: { flex: 1 },
  scroll: { paddingBottom: 40, paddingHorizontal: UI.padding, paddingTop: 12 },
  list: { flex: 1, paddingHorizontal: UI.padding, paddingTop: 12 },
  stack: { gap: 14 },
  step: { gap: 10, padding: 16 },
  stepHeader: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  stepTitle: { color: UI.ink, fontFamily: FONT.extrabold, fontSize: 16 },
  desc: { color: UI.muted, fontFamily: FONT.regular, fontSize: 13, lineHeight: 18 },
  label: { color: UI.ink, fontFamily: FONT.semibold, fontSize: 13 },
  input: {
    borderColor: UI.border,
    borderRadius: 14,
    borderWidth: 1,
    color: UI.ink,
    fontFamily: FONT.medium,
    fontSize: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  warn: { color: UI.danger, fontFamily: FONT.semibold, fontSize: 12 },
  row: { flexDirection: 'row', gap: 8 },
  half: { flex: 1, minHeight: 44, paddingHorizontal: 10 },
  success: { backgroundColor: '#FFF7ED', borderColor: UI.accent, borderRadius: 12, borderWidth: 1, padding: 12 },
  successText: { color: '#9A3412', fontFamily: FONT.semibold, fontSize: 12, lineHeight: 18 },
  error: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5', borderRadius: 12, borderWidth: 1, padding: 12 },
  errorText: { color: '#991B1B', fontFamily: FONT.semibold, fontSize: 12, lineHeight: 18 },
  bottomBar: {
    borderTopColor: UI.line,
    borderTopWidth: 1,
    gap: 8,
    paddingBottom: 16,
    paddingHorizontal: UI.padding,
    paddingTop: 12,
  },
  bottomInfo: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  bottomLabel: { color: UI.ink, fontFamily: FONT.bold, fontSize: 13 },
  bottomCount: { color: UI.muted, fontFamily: FONT.medium, fontSize: 12 },
});
