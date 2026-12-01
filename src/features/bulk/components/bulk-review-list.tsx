import { useMemo, useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { EMPTY_CARD, EMPTY_TEXT } from '@/components/common/empty-card';
import { FigmaIcon, type FigmaIconName } from '@/components/common/FigmaIcon';
import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { PillTabsBar } from '@/features/aslab-dashboard/components/dashboard-ui';

import type {
  BulkFieldSpec,
  BulkReviewRow,
  BulkReviewSummary,
} from '../types';
import { summarizeBulkRows } from '../validation-engine';
import BulkRowEditModal from './bulk-row-edit-modal';

export type BulkReviewFilter = 'all' | 'accepted' | 'denied' | 'errors';

export interface BulkToggleFeedback {
  rejectedReason?: string | null;
}

interface BulkReviewListProps<T> {
  rows: readonly BulkReviewRow<T>[];
  fields: readonly BulkFieldSpec[];
  summary?: BulkReviewSummary;
  onToggleRowStatus: (rowId: string) => BulkToggleFeedback | void;
  onEditRow: (
    rowId: string,
    updatedRaw: Record<string, string>,
  ) => Promise<void> | void;
  onAcceptAllValid: () => void;
  onDenyAll: () => void;
  emptyMessage?: string;
  headerExtra?: ReactNode;
}

const FILTER_OPTIONS: { key: BulkReviewFilter; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'accepted', label: 'Diterima' },
  { key: 'denied', label: 'Ditolak' },
  { key: 'errors', label: 'Error' },
];

const C = {
  ink: '#000000',
  accent: '#F47321',
  green: '#34C759',
  yellow: '#FFCC00',
  red: '#FF383C',
  grey: '#C7C7CC',
  muted: '#8E8E93',
  white: '#FFFFFF',
};

/**
 * Daftar review & perbaikan data bulk import (FR-07 & FR-08): kartu ringkasan, filter
 * status, lalu kartu per baris dengan tombol bulat edit & terima/tolak.
 */
export default function BulkReviewList<T>({
  rows,
  fields,
  summary: summaryProp,
  onToggleRowStatus,
  onEditRow,
  onAcceptAllValid,
  onDenyAll,
  emptyMessage = 'Belum ada data hasil parsing untuk direview.',
  headerExtra,
}: BulkReviewListProps<T>) {
  const [filter, setFilter] = useState<BulkReviewFilter>('all');
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [toggleWarning, setToggleWarning] = useState<{
    rowId: string;
    message: string;
  } | null>(null);

  const summary = useMemo(
    () => summaryProp ?? summarizeBulkRows(rows),
    [rows, summaryProp],
  );

  const filteredRows = useMemo(() => {
    switch (filter) {
      case 'accepted':
        return rows.filter((row) => row.status === 'accepted');
      case 'denied':
        return rows.filter((row) => row.status === 'denied');
      case 'errors':
        return rows.filter((row) => row.errors.length > 0);
      case 'all':
      default:
        return rows;
    }
  }, [rows, filter]);

  const editingRow = useMemo(
    () => rows.find((row) => row.rowId === editingRowId) ?? null,
    [rows, editingRowId],
  );

  const validButDeniedCount = useMemo(
    () =>
      rows.filter(
        (row) => row.errors.length === 0 && row.status === 'denied',
      ).length,
    [rows],
  );

  function handleToggleRow(row: BulkReviewRow<T>) {
    const result = onToggleRowStatus(row.rowId);
    if (result?.rejectedReason) {
      setToggleWarning({
        rowId: row.rowId,
        message: result.rejectedReason,
      });
      return;
    }

    if (row.errors.length > 0 && row.status === 'denied') {
      setToggleWarning({
        rowId: row.rowId,
        message: `Baris #${row.rowIndex} masih bermasalah (${row.errors.length} error). Perbaiki lewat tombol edit sebelum menerima baris ini.`,
      });
      return;
    }

    if (toggleWarning?.rowId === row.rowId) {
      setToggleWarning(null);
    }
  }

  async function handleSaveEdit(
    rowId: string,
    updatedRaw: Record<string, string>,
  ) {
    setSavingEdit(true);
    setEditError(null);
    try {
      await onEditRow(rowId, updatedRaw);
      setEditingRowId(null);
      if (toggleWarning?.rowId === rowId) {
        setToggleWarning(null);
      }
    } catch (error) {
      setEditError(
        error instanceof Error
          ? error.message
          : 'Gagal menyimpan perubahan dan memvalidasi ulang baris.',
      );
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {headerExtra}

        {/* RINGKASAN */}
        <View style={styles.card}>
          <View style={styles.stats}>
            <Stat label="Total" value={summary.total} color={C.ink} />
            <Stat label="Diterima" value={summary.accepted} color={C.green} />
            <Stat label="Ditolak" value={summary.denied} color={C.muted} />
            <Stat label="Bermasalah" value={summary.withErrors} color={summary.withErrors > 0 ? C.red : C.muted} />
          </View>

          {summary.duplicateInFile > 0 || summary.duplicateInDb > 0 ? (
            <Text style={styles.duplicateText}>
              Duplikat: {summary.duplicateInFile} di file, {summary.duplicateInDb} sudah terdaftar.
            </Text>
          ) : null}

          <View style={styles.bulkActions}>
            <Pill
              label="Terima Semua Valid"
              disabled={validButDeniedCount === 0}
              onPress={() => {
                setToggleWarning(null);
                onAcceptAllValid();
              }}
            />
            <Pill
              label="Tolak Semua"
              outline
              disabled={summary.accepted === 0}
              onPress={() => {
                setToggleWarning(null);
                onDenyAll();
              }}
            />
          </View>
        </View>

        {/* FILTER STATUS */}
        <PillTabsBar<BulkReviewFilter> options={FILTER_OPTIONS} value={filter} onChange={setFilter} compact />

        {/* DAFTAR BARIS */}
        {filteredRows.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              {rows.length === 0 ? emptyMessage : 'Tidak ada baris yang cocok dengan filter'}
            </Text>
          </View>
        ) : (
          filteredRows.map((row) => {
            const hasErrors = row.errors.length > 0;
            const isAccepted = row.status === 'accepted';
            const rowWarning = toggleWarning?.rowId === row.rowId ? toggleWarning.message : null;

            return (
              <View key={row.rowId} style={[styles.card, hasErrors && styles.cardError]}>
                <View style={styles.rowHeader}>
                  <Text style={styles.rowNumber}>Baris #{row.rowIndex}</Text>
                  <View style={styles.chips}>
                    {row.isDuplicateInFile ? <Chip label="DUPLIKAT FILE" color={C.yellow} /> : null}
                    {row.isDuplicateInDb ? <Chip label="SUDAH TERDAFTAR" color={C.yellow} /> : null}
                    <Chip label={isAccepted ? 'DITERIMA' : 'DITOLAK'} color={isAccepted ? C.green : null} />
                  </View>
                </View>

                <View style={styles.fields}>
                  {fields.map((field) => {
                    const value = (row.raw[field.key] ?? '').trim();
                    const missing = Boolean(field.required) && value.length === 0;
                    return (
                      <View key={`${row.rowId}-${field.key}`} style={styles.fieldRow}>
                        <Text style={styles.fieldLabel}>{field.label}</Text>
                        <Text
                          style={[styles.fieldValue, missing && styles.fieldMissing, !value && !missing && styles.fieldEmpty]}
                          numberOfLines={2}
                        >
                          {value || (missing ? 'Wajib diisi' : '-')}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                {hasErrors ? (
                  <View style={styles.errorBox}>
                    {row.errors.map((err, idx) => (
                      <Text key={`${row.rowId}-msg-${idx}`} style={styles.errorText}>
                        • {err}
                      </Text>
                    ))}
                  </View>
                ) : null}

                {rowWarning ? <Text style={styles.warningText}>{rowWarning}</Text> : null}

                {/* Aksi: edit, lalu terima / tolak baris. */}
                <View style={styles.rowActions}>
                  <RoundButton
                    icon="editBold"
                    color={C.accent}
                    label={`Edit baris ${row.rowIndex}`}
                    onPress={() => {
                      setEditError(null);
                      setEditingRowId(row.rowId);
                    }}
                  />
                  <RoundButton
                    icon={isAccepted ? 'declineBold' : 'acceptBold'}
                    color={isAccepted ? C.red : hasErrors ? C.grey : C.green}
                    label={isAccepted ? `Tolak baris ${row.rowIndex}` : `Terima baris ${row.rowIndex}`}
                    onPress={() => handleToggleRow(row)}
                  />
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      <BulkRowEditModal
        visible={editingRow !== null}
        row={editingRow}
        fields={fields}
        saving={savingEdit}
        errorMessage={editError}
        onClose={() => {
          if (!savingEdit) {
            setEditingRowId(null);
            setEditError(null);
          }
        }}
        onSave={handleSaveEdit}
      />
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

/** Chip kecil; `color` null = abu-abu bergaris. */
function Chip({ label, color }: { label: string; color: string | null }) {
  return (
    <View style={[styles.chip, color ? { backgroundColor: color } : styles.chipOutline]}>
      <Text style={[styles.chipText, !color && styles.chipTextMuted]}>{label}</Text>
    </View>
  );
}

function Pill({
  label,
  onPress,
  outline = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  outline?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        outline ? styles.pillOutline : styles.pillFilled,
        disabled && styles.dim,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.pillText, outline && styles.pillTextOutline]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function RoundButton({
  icon,
  color,
  label,
  onPress,
}: {
  icon: FigmaIconName;
  color: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.round, { backgroundColor: color }, pressed && styles.pressed]}
    >
      <FigmaIcon name={icon} size={20} color={C.white} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    gap: 10,
    paddingBottom: 24,
  },
  card: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 18,
    borderWidth: 1,
    gap: 10,
    padding: 14,
  },
  cardError: {
    borderColor: C.red,
  },
  stats: {
    flexDirection: 'row',
    gap: 6,
  },
  stat: {
    alignItems: 'center',
    backgroundColor: PAGE_BG,
    borderRadius: 12,
    flex: 1,
    paddingVertical: 8,
  },
  statValue: {
    fontFamily: FONT.bold,
    fontSize: 20,
    letterSpacing: -0.6,
  },
  statLabel: {
    color: C.muted,
    fontFamily: FONT.medium,
    fontSize: 10.5,
  },
  duplicateText: {
    color: C.muted,
    fontFamily: FONT.medium,
    fontSize: 12,
  },
  bulkActions: {
    flexDirection: 'row',
    gap: 8,
  },
  pill: {
    alignItems: 'center',
    borderRadius: 17,
    flex: 1,
    height: 34,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  pillFilled: {
    backgroundColor: C.accent,
  },
  pillOutline: {
    backgroundColor: CARD_BG,
    borderColor: C.accent,
    borderWidth: 1,
  },
  pillText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 12.5,
    letterSpacing: -0.3,
  },
  pillTextOutline: {
    color: C.accent,
  },
  dim: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.7,
  },
  empty: {
    ...EMPTY_CARD,
    height: 96,
  },
  emptyText: {
    ...EMPTY_TEXT,
  },
  rowHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
  },
  rowNumber: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 14,
    letterSpacing: -0.3,
  },
  chips: {
    flexDirection: 'row',
    flexShrink: 1,
    flexWrap: 'wrap',
    gap: 4,
    justifyContent: 'flex-end',
  },
  chip: {
    alignItems: 'center',
    borderRadius: 9,
    height: 18,
    justifyContent: 'center',
    paddingHorizontal: 9,
  },
  chipOutline: {
    backgroundColor: '#F2F2F7',
    borderColor: C.grey,
    borderWidth: 1,
  },
  chipText: {
    color: C.white,
    fontFamily: FONT.bold,
    fontSize: 7.5,
    letterSpacing: 0.2,
  },
  chipTextMuted: {
    color: C.muted,
  },
  fields: {
    gap: 4,
  },
  fieldRow: {
    flexDirection: 'row',
    gap: 10,
  },
  fieldLabel: {
    color: C.muted,
    fontFamily: FONT.medium,
    fontSize: 12.5,
    width: 92,
  },
  fieldValue: {
    color: C.ink,
    flex: 1,
    fontFamily: FONT.semibold,
    fontSize: 12.5,
  },
  fieldMissing: {
    color: C.red,
  },
  fieldEmpty: {
    color: C.grey,
  },
  errorBox: {
    gap: 2,
  },
  errorText: {
    color: C.red,
    fontFamily: FONT.medium,
    fontSize: 12,
    lineHeight: 16,
  },
  warningText: {
    color: '#B58900',
    fontFamily: FONT.medium,
    fontSize: 12,
    lineHeight: 16,
  },
  rowActions: {
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'flex-end',
  },
  round: {
    alignItems: 'center',
    borderRadius: 19,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
});
