import { useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FigmaIcon } from '@/components/common/FigmaIcon';
import { BORDER_COLOR, CARD_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { classDisplayName, jadwalLabel } from '@/features/academic/mappers';
import { transferAsprak, transferPraktikan } from '@/features/academic/services/class-member-service';
import type { ClassMemberRole, MataKuliah, PracticumClass, Room } from '@/features/academic/types';
import { ASPRAK_COLORS as C, EmptyNote, MetaItem } from '@/features/assistant/components/asprak-ui';
import { notifyClassJoined } from '@/features/notifications/services/notification-triggers';

/**
 * Modal Pindah Anggota (dibuka dari kartu anggota di Detail Kelas): pilih kelas tujuan lalu
 * pindahkan satu orang. Praktikan & Asprak hanya bisa pindah ke kelas dengan mata kuliah yang
 * sama; praktikan juga harus pada periode yang sama.
 */
export default function TransferMemberModal({
  visible,
  role,
  userId,
  memberName,
  source,
  classes,
  mataKuliahById,
  roomById,
  onClose,
  onDone,
}: {
  visible: boolean;
  role: ClassMemberRole;
  userId: string;
  memberName: string;
  source: PracticumClass;
  classes: readonly PracticumClass[];
  mataKuliahById: ReadonlyMap<string, MataKuliah>;
  roomById: ReadonlyMap<string, Room>;
  onClose: () => void;
  /** Dipanggil setelah berhasil, dengan pesan untuk ditampilkan. */
  onDone: (message: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const [targetId, setTargetId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const targets = useMemo(
    () =>
      classes
        .filter((kelas) =>
          kelas.id !== source.id &&
          kelas.mataKuliahId === source.mataKuliahId &&
          (role === 'asprak' || kelas.periode === source.periode),
        )
        .sort((a, b) => a.kode.localeCompare(b.kode, 'id')),
    [classes, source, role],
  );

  function close() {
    if (saving) return;
    setTargetId('');
    setError('');
    onClose();
  }

  async function submit() {
    const target = targets.find((kelas) => kelas.id === targetId);
    if (!target) return;
    setSaving(true);
    setError('');
    try {
      const run = role === 'praktikan' ? transferPraktikan : transferAsprak;
      const result = await run(source.id, target.id, [userId]);
      if (result.error || result.transferredCount === 0) {
        setError(result.error ?? 'Pemindahan gagal dijalankan.');
        return;
      }
      void notifyClassJoined({ uids: [userId], role, className: target.kode, moved: true });
      setTargetId('');
      onDone(`${memberName} dipindahkan ke ${target.kode}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat memindahkan anggota.');
    } finally {
      setSaving(false);
    }
  }

  const roleLabel = role === 'praktikan' ? 'Praktikan' : 'Asprak';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Tutup" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 22 }]}>
          <View style={styles.handle} />
          <Text style={styles.title} accessibilityRole="header">
            Pindahkan {roleLabel}
          </Text>
          <Text style={styles.message} numberOfLines={1}>
            <Text style={styles.strong}>{memberName}</Text> · {source.kode}
          </Text>

          {targets.length === 0 ? (
            <EmptyNote
              text={
                role === 'praktikan'
                  ? 'Belum ada kelas lain dengan mata kuliah dan periode yang sama.'
                  : 'Belum ada kelas lain dengan mata kuliah yang sama.'
              }
            />
          ) : (
            <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
              {targets.map((kelas) => {
                const selected = kelas.id === targetId;
                return (
                  <Pressable
                    key={kelas.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected, disabled: saving }}
                    disabled={saving}
                    onPress={() => setTargetId(kelas.id)}
                    style={({ pressed }) => [styles.option, selected && styles.optionSelected, pressed && styles.pressed]}
                  >
                    <View style={styles.optionText}>
                      <Text style={styles.optionTitle} numberOfLines={1}>
                        {classDisplayName(mataKuliahById.get(kelas.mataKuliahId), kelas)} ({kelas.kode})
                      </Text>
                      <View style={styles.metaRow}>
                        <MetaItem icon="timeBold" text={jadwalLabel(kelas.jadwal)} />
                        <MetaItem icon="locationBold" text={roomById.get(kelas.labId)?.nama ?? '-'} />
                      </View>
                    </View>
                    <View style={[styles.radio, selected && styles.radioSelected]}>
                      {selected ? <FigmaIcon name="acceptBold" size={22} color={C.accent} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={close}
              style={({ pressed }) => [styles.button, styles.cancel, pressed && styles.pressed]}
            >
              <Text style={styles.cancelText}>Batal</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !targetId || saving }}
              disabled={!targetId || saving}
              onPress={() => void submit()}
              style={({ pressed }) => [
                styles.button,
                styles.confirm,
                (!targetId || saving) && styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              {saving ? <ActivityIndicator color={C.white} /> : <Text style={styles.confirmText}>Pindahkan</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#F2F4F5',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    gap: 12,
    maxHeight: '85%',
    paddingHorizontal: 22,
    paddingTop: 12,
  },
  handle: {
    alignSelf: 'center',
    backgroundColor: C.grey,
    borderRadius: 3,
    height: 5,
    width: 40,
  },
  title: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 22,
    letterSpacing: -1,
    textAlign: 'center',
  },
  message: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 13,
    letterSpacing: -0.2,
    lineHeight: 18,
    textAlign: 'center',
  },
  strong: {
    color: C.ink,
    fontFamily: FONT.semibold,
  },
  list: {
    flexGrow: 0,
  },
  listContent: {
    gap: 6,
  },
  option: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    paddingLeft: 16,
    paddingRight: 12,
    paddingVertical: 12,
  },
  optionSelected: {
    borderColor: C.accent,
  },
  optionText: {
    flex: 1,
    gap: 5,
  },
  optionTitle: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 14,
    letterSpacing: -0.3,
  },
  metaRow: {
    columnGap: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 3,
  },
  radio: {
    alignItems: 'center',
    borderColor: C.grey,
    borderRadius: 7,
    borderWidth: 1,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  radioSelected: {
    borderWidth: 0,
  },
  error: {
    color: C.red,
    fontFamily: FONT.medium,
    fontSize: 12.5,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  button: {
    alignItems: 'center',
    borderRadius: 14,
    flex: 1,
    height: 46,
    justifyContent: 'center',
  },
  cancel: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderWidth: 1,
  },
  confirm: {
    backgroundColor: C.accent,
  },
  disabled: {
    opacity: 0.45,
  },
  cancelText: {
    color: C.ink,
    fontFamily: FONT.semibold,
    fontSize: 15,
  },
  confirmText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 15,
  },
  pressed: {
    opacity: 0.7,
  },
});
