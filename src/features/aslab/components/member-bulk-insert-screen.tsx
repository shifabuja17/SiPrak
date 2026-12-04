import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import ConfirmModal from '@/components/common/ConfirmModal';
import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { useAcademicCatalog } from '@/features/academic/hooks/use-academic-catalog';
import { classDisplayName } from '@/features/academic/mappers';
import {
  bulkInsertAsprak,
  bulkInsertPraktikan,
  getActiveCourseClassMembers,
  getClassMembersForClass,
  loadUsersLookupMap,
  type BulkInsertMembersResult,
} from '@/features/academic/services/class-member-service';
import type { ClassMember, ClassMemberRole, PracticumClass } from '@/features/academic/types';
import { ASPRAK_COLORS as C, ASPRAK_H_PADDING, EmptyNote } from '@/features/assistant/components/asprak-ui';
import {
  ASPRAK_BULK_FIELDS,
  ASPRAK_BULK_REQUIRED_HEADERS,
  ASPRAK_TEMPLATE_DEFINITION,
  BULK_MAX_ROWS,
  BulkReviewList,
  PRAKTIKAN_BULK_FIELDS,
  PRAKTIKAN_BULK_REQUIRED_HEADERS,
  PRAKTIKAN_TEMPLATE_DEFINITION,
  acceptAllValidRows,
  buildUsersLookupMap,
  denyAllRows,
  downloadAsprakTemplate,
  downloadPraktikanTemplate,
  parseBulkFile,
  pickBulkDocument,
  summarizeBulkRows,
  toggleBulkRowStatus,
  updateAsprakRowAndRevalidate,
  updatePraktikanRowAndRevalidate,
  validateAsprakRows,
  validatePraktikanRows,
  type BulkAsprakItem,
  type BulkFileFormat,
  type BulkParsedRow,
  type BulkPraktikanItem,
  type BulkReviewRow,
  type TemplateDownloadResult,
  type UsersLookupMap,
} from '@/features/bulk';
import HistoryHeader from '@/features/praktikan/components/history-header';
import { showTemplateDownloadNotification } from '@/features/bulk/download-notification';
import { DetailHeading } from '@/features/praktikan/components/session-detail-ui';

type Item = BulkPraktikanItem | BulkAsprakItem;
type Row = BulkReviewRow<Item>;

interface Context {
  members: ClassMember[];
  /** Praktikan aktif di kelas lain mata kuliah & periode yang sama. */
  courseMembers: ClassMember[];
}

/** Perbedaan alur bulk Praktikan & Asprak. */
interface RoleAdapter {
  label: string;
  fields: typeof PRAKTIKAN_BULK_FIELDS;
  requiredHeaders: readonly string[];
  headers: readonly string[];
  download: (format: BulkFileFormat) => Promise<TemplateDownloadResult>;
  loadContext: (kelas: PracticumClass) => Promise<Context>;
  validate: (rows: BulkParsedRow[], kelas: PracticumClass, ctx: Context, users: UsersLookupMap, previous?: Row[]) => Promise<Row[]>;
  update: (rows: Row[], rowId: string, raw: Record<string, string>, kelas: PracticumClass, ctx: Context, users: UsersLookupMap) => Promise<Row[]>;
  insert: (classId: string, rows: Row[]) => Promise<BulkInsertMembersResult>;
}

const ADAPTERS: Record<ClassMemberRole, RoleAdapter> = {
  praktikan: {
    label: 'Praktikan',
    fields: PRAKTIKAN_BULK_FIELDS,
    requiredHeaders: PRAKTIKAN_BULK_REQUIRED_HEADERS,
    headers: PRAKTIKAN_TEMPLATE_DEFINITION.headers,
    download: downloadPraktikanTemplate,
    loadContext: async (kelas) => {
      const [members, courseMembers] = await Promise.all([getClassMembersForClass(kelas.id), getActiveCourseClassMembers(kelas)]);
      return { members, courseMembers };
    },
    validate: (rows, kelas, ctx, users, previous) =>
      validatePraktikanRows(rows, kelas.id, ctx.members, users, {
        courseMembers: ctx.courseMembers,
        previousRows: previous as BulkReviewRow<BulkPraktikanItem>[] | undefined,
      }) as Promise<Row[]>,
    update: (rows, rowId, raw, kelas, ctx, users) =>
      updatePraktikanRowAndRevalidate(rows as BulkReviewRow<BulkPraktikanItem>[], rowId, raw, kelas.id, ctx.members, users, {
        courseMembers: ctx.courseMembers,
      }) as Promise<Row[]>,
    insert: (classId, rows) => bulkInsertPraktikan(classId, rows as BulkReviewRow<BulkPraktikanItem>[]),
  },
  asprak: {
    label: 'Asprak',
    fields: ASPRAK_BULK_FIELDS,
    requiredHeaders: ASPRAK_BULK_REQUIRED_HEADERS,
    headers: ASPRAK_TEMPLATE_DEFINITION.headers,
    download: downloadAsprakTemplate,
    loadContext: async (kelas) => ({ members: await getClassMembersForClass(kelas.id), courseMembers: [] }),
    validate: (rows, kelas, ctx, users, previous) =>
      validateAsprakRows(rows, kelas.id, ctx.members, users, {
        previousRows: previous as BulkReviewRow<BulkAsprakItem>[] | undefined,
      }) as Promise<Row[]>,
    update: (rows, rowId, raw, kelas, ctx, users) =>
      updateAsprakRowAndRevalidate(rows as BulkReviewRow<BulkAsprakItem>[], rowId, raw, kelas.id, ctx.members, users) as Promise<Row[]>,
    insert: (classId, rows) => bulkInsertAsprak(classId, rows as BulkReviewRow<BulkAsprakItem>[]),
  },
};

const EMPTY_USERS = buildUsersLookupMap([]);
const EMPTY_CONTEXT: Context = { members: [], courseMembers: [] };

function errorText(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Bulk Insert Praktikan / Asprak untuk satu kelas (dibuka dari tombol Bulk di modal Tambah
 * pada Detail Kelas): unduh template, unggah CSV/XLSX, periksa baris, lalu simpan.
 */
export default function MemberBulkInsertScreen({ role }: { role: ClassMemberRole }) {
  const adapter = ADAPTERS[role];
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ classId?: string }>();
  const classId = (Array.isArray(params.classId) ? params.classId[0] : params.classId)?.trim() ?? '';
  const catalog = useAcademicCatalog();
  const kelas = catalog.classById.get(classId) ?? null;

  const [users, setUsers] = useState<UsersLookupMap>(EMPTY_USERS);
  const [context, setContext] = useState<Context>(EMPTY_CONTEXT);
  const [downloading, setDownloading] = useState<BulkFileFormat | null>(null);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [fileName, setFileName] = useState('');
  const [reviewRows, setReviewRows] = useState<Row[]>([]);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<BulkInsertMembersResult | null>(null);

  const summary = useMemo(() => summarizeBulkRows(reviewRows), [reviewRows]);

  useEffect(() => {
    let active = true;
    loadUsersLookupMap()
      .then((map) => {
        if (active) setUsers(map);
      })
      .catch((err: unknown) => {
        if (active) setError(errorText(err, 'Gagal memuat daftar akun.'));
      });
    return () => {
      active = false;
    };
  }, []);

  const refreshContext = useCallback(async () => {
    if (!kelas) return EMPTY_CONTEXT;
    const next = await adapter.loadContext(kelas);
    setContext(next);
    return next;
  }, [adapter, kelas]);

  async function download(format: BulkFileFormat) {
    setDownloading(format);
    setError('');
    setNotice('');
    try {
      const res = await adapter.download(format);
      if (res.destination === 'downloads') {
        setNotice(`Download selesai! Template "${res.fileName}" berhasil disimpan di folder Downloads.`);
        if (res.uri) {
          await showTemplateDownloadNotification(res.fileName, res.uri, res.format);
        }
      } else if (res.destination === 'browser') {
        setNotice(`Template "${res.fileName}" berhasil diunduh.`);
      } else {
        setNotice(`Template "${res.fileName}" siap disimpan. Pilih "Simpan ke File" pada menu yang muncul.`);
      }
    } catch (err) {
      setError(errorText(err, 'Gagal menyiapkan template.'));
    } finally {
      setDownloading(null);
    }
  }

  async function upload() {
    if (!kelas) return;
    setError('');
    setNotice('');
    setUploading(true);
    try {
      const picked = await pickBulkDocument();
      if (!picked) return;
      const parsed = await parseBulkFile(picked, {
        requiredHeaders: adapter.requiredHeaders,
        expectedHeaders: adapter.headers,
        maxRows: BULK_MAX_ROWS,
      });
      const ctx = await refreshContext();
      setReviewRows(await adapter.validate(parsed.rows, kelas, ctx, users));
      setFileName(`${parsed.fileName} · ${parsed.totalRows} baris`);
      setNotice(`Memuat ${parsed.totalRows} baris. Periksa sebelum menyimpan.`);
    } catch (err) {
      setError(errorText(err, 'Gagal membaca file.'));
    } finally {
      setUploading(false);
    }
  }

  async function editRow(rowId: string, raw: Record<string, string>) {
    if (!kelas) throw new Error('Kelas tidak ditemukan.');
    setReviewRows(await adapter.update(reviewRows, rowId, raw, kelas, context, users));
  }

  async function save() {
    setConfirmVisible(false);
    if (!kelas) return;
    setSaving(true);
    setError('');
    try {
      setResult(await adapter.insert(kelas.id, reviewRows));
      await refreshContext();
    } catch (err) {
      setError(errorText(err, `Gagal menyimpan ${adapter.label.toLowerCase()}.`));
    } finally {
      setSaving(false);
    }
  }

  function closeResult() {
    const saved = (result?.savedCount ?? 0) > 0;
    setResult(null);
    if (saved) {
      setReviewRows([]);
      setFileName('');
      setNotice(`${adapter.label} berhasil disimpan ke ${kelas?.kode ?? 'kelas'}.`);
    }
  }

  const header = (
    <View style={styles.stack}>
      {kelas ? (
        <DetailHeading title={classDisplayName(catalog.mataKuliahById.get(kelas.mataKuliahId), kelas)} />
      ) : null}

      <Section number={1} title="Template & File">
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
          disabled={saving || !kelas}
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
      <HistoryHeader title={`Bulk ${adapter.label}`} art="rectangles" onBack={() => router.back()} />

      {!kelas ? (
        <View style={styles.scroll}>
          <EmptyNote text={catalog.loading ? 'Memuat kelas...' : 'Kelas tidak ditemukan. Buka dari Detail Kelas.'} />
        </View>
      ) : reviewRows.length === 0 ? (
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
          showsVerticalScrollIndicator={false}
        >
          {header}
        </ScrollView>
      ) : (
        <View style={styles.flex}>
          <View style={styles.list}>
            <BulkReviewList
              rows={reviewRows}
              fields={adapter.fields}
              summary={summary}
              headerExtra={header}
              onToggleRowStatus={(rowId) => {
                const toggled = toggleBulkRowStatus(reviewRows, rowId);
                if (toggled.changed) setReviewRows(toggled.rows);
                return { rejectedReason: toggled.rejectedReason };
              }}
              onEditRow={editRow}
              onAcceptAllValid={() => setReviewRows((rows) => acceptAllValidRows(rows))}
              onDenyAll={() => setReviewRows((rows) => denyAllRows(rows))}
            />
          </View>
          <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
            <View style={styles.bottomInfo}>
              <Text style={styles.bottomLabel} numberOfLines={1}>
                {kelas.kode}
              </Text>
              <Text style={styles.bottomCount}>
                {summary.accepted} diterima · {summary.denied} ditolak
              </Text>
            </View>
            <PillBtn
              label={`Simpan ${summary.accepted} ${adapter.label}`}
              loading={saving}
              disabled={summary.accepted === 0 || saving}
              onPress={() => setConfirmVisible(true)}
            />
          </View>
        </View>
      )}

      <ConfirmModal
        visible={confirmVisible}
        title={`Simpan ${adapter.label}?`}
        message={`${summary.accepted} ${adapter.label.toLowerCase()} akan ditambahkan ke ${kelas?.kode ?? ''}.`}
        confirmText="Ya, Simpan"
        cancelText="Periksa Lagi"
        onConfirm={() => void save()}
        onCancel={() => setConfirmVisible(false)}
      />

      <ResultModal result={result} onClose={closeResult} />
    </View>
  );
}

// ==========================================
// RINGKASAN HASIL SIMPAN
// ==========================================

function ResultModal({ result, onClose }: { result: BulkInsertMembersResult | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={result !== null} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 22 }]}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>Hasil Simpan</Text>
          {result ? (
            <>
              {result.batchError ? <Banner text={result.batchError} color={C.red} /> : null}
              <View style={styles.stats}>
                <Stat label="Berhasil" value={result.savedCount} color={C.green} />
                <Stat label="Dilewati" value={result.skippedCount} color={C.muted} />
                <Stat label="Gagal" value={result.failedCount} color={result.failedCount > 0 ? C.red : C.muted} />
              </View>
              <ScrollView style={styles.resultList} contentContainerStyle={styles.resultContent}>
                {result.items.map((item) => (
                  <View key={`${item.rowIndex}-${item.email}`} style={styles.resultItem}>
                    <View style={styles.resultTop}>
                      <Text style={styles.resultName} numberOfLines={1}>
                        #{item.rowIndex} {item.nama}
                      </Text>
                      <Text
                        style={[
                          styles.resultStatus,
                          { color: item.status === 'saved' ? C.green : item.status === 'failed' ? C.red : C.muted },
                        ]}
                      >
                        {item.status === 'saved' ? 'Berhasil' : item.status === 'failed' ? 'Gagal' : 'Dilewati'}
                      </Text>
                    </View>
                    {item.status !== 'saved' ? <Text style={styles.resultReason}>{item.reason}</Text> : null}
                  </View>
                ))}
              </ScrollView>
            </>
          ) : null}
          <PillBtn label="Tutup" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

// ==========================================
// KOMPONEN
// ==========================================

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

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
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
  backdrop: { backgroundColor: 'rgba(0, 0, 0, 0.45)', flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: PAGE_BG,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    gap: 12,
    maxHeight: '85%',
    paddingHorizontal: 22,
    paddingTop: 12,
  },
  handle: { alignSelf: 'center', backgroundColor: C.grey, borderRadius: 3, height: 5, width: 40 },
  sheetTitle: { color: C.ink, fontFamily: FONT.bold, fontSize: 22, letterSpacing: -1, textAlign: 'center' },
  stats: { flexDirection: 'row', gap: 6 },
  stat: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    paddingVertical: 8,
  },
  statValue: { fontFamily: FONT.bold, fontSize: 20, letterSpacing: -0.6 },
  statLabel: { color: C.muted, fontFamily: FONT.medium, fontSize: 10.5 },
  resultList: { flexGrow: 0 },
  resultContent: { gap: 6 },
  resultItem: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 14,
    borderWidth: 1,
    gap: 2,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  resultTop: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  resultName: { color: C.ink, flex: 1, fontFamily: FONT.semibold, fontSize: 13 },
  resultStatus: { fontFamily: FONT.semibold, fontSize: 12 },
  resultReason: { color: C.muted, fontFamily: FONT.regular, fontSize: 12 },
});
