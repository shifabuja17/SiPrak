import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FigmaIcon } from '@/components/common/FigmaIcon';
import SearchField from '@/components/common/search-field';
import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import {
  addSingleAsprak,
  addSinglePraktikan,
  getActiveCourseClassMembers,
  getClassMembersForClass,
  loadUsersLookupMap,
} from '@/features/academic/services/class-member-service';
import type { ClassMember, ClassMemberRole, PracticumClass } from '@/features/academic/types';
import { ASPRAK_COLORS as C, EmptyNote } from '@/features/assistant/components/asprak-ui';
import type { LookupUserRecord } from '@/features/bulk';
import { notifyClassJoined } from '@/features/notifications/services/notification-triggers';

const ROLE_LABEL: Record<ClassMemberRole, string> = { praktikan: 'Praktikan', asprak: 'Asprak' };
const ROLE_ACCOUNT: Record<ClassMemberRole, LookupUserRecord['role']> = { praktikan: 'PRAKTIKAN', asprak: 'ASPRAK' };

type Availability = 'ok' | 'here' | 'other';

/**
 * Modal Tambah Praktikan / Asprak (dari Detail Kelas): cari akun sesuai peran lalu tambahkan
 * satu per satu. Praktikan yang sudah aktif di kelas lain mata kuliah & periode yang sama
 * tidak bisa ditambahkan. "Bulk" di kanan atas membuka halaman unggah CSV/XLSX.
 */
export default function AddMemberModal({
  visible,
  role,
  kelas,
  onClose,
  onBulk,
}: {
  visible: boolean;
  role: ClassMemberRole;
  kelas: PracticumClass;
  onClose: () => void;
  onBulk: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {/* Isi dipasang ulang tiap modal dibuka sehingga data selalu terbaru. */}
      {visible ? <Content role={role} kelas={kelas} onClose={onClose} onBulk={onBulk} /> : null}
    </Modal>
  );
}

function Content({
  role,
  kelas,
  onClose,
  onBulk,
}: {
  role: ClassMemberRole;
  kelas: PracticumClass;
  onClose: () => void;
  onBulk: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [users, setUsers] = useState<LookupUserRecord[] | null>(null);
  const [members, setMembers] = useState<ClassMember[]>([]);
  const [courseMembers, setCourseMembers] = useState<ClassMember[]>([]);
  const [search, setSearch] = useState('');
  const [savingUid, setSavingUid] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const label = ROLE_LABEL[role];

  const loadMembers = () =>
    Promise.all([
      getClassMembersForClass(kelas.id),
      role === 'praktikan' ? getActiveCourseClassMembers(kelas) : Promise.resolve([] as ClassMember[]),
    ]);

  async function refreshMembers() {
    const [classMembers, siblings] = await loadMembers();
    setMembers(classMembers);
    setCourseMembers(siblings);
  }

  useEffect(() => {
    let active = true;
    Promise.all([loadUsersLookupMap(ROLE_ACCOUNT[role]), loadMembers()])
      .then(([map, [classMembers, siblings]]) => {
        if (!active) return;
        setUsers(map.all);
        setMembers(classMembers);
        setCourseMembers(siblings);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat daftar akun.');
        setUsers([]);
      });
    return () => {
      active = false;
    };
    // Dimuat sekali saat modal dibuka.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const availability = useMemo(() => {
    const result = new Map<string, Availability>();
    for (const member of courseMembers) {
      if (member.aktif && member.classId !== kelas.id) result.set(member.userId, 'other');
    }
    for (const member of members) {
      if (member.aktif) result.set(member.userId, 'here');
    }
    return result;
  }, [members, courseMembers, kelas.id]);

  const candidates = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (users ?? [])
      .filter(
        (user) =>
          !query ||
          user.nama.toLowerCase().includes(query) ||
          (user.nim ?? '').toLowerCase().includes(query) ||
          user.email.toLowerCase().includes(query),
      )
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }, [users, search]);

  async function add(user: LookupUserRecord) {
    setSavingUid(user.uid);
    setNotice('');
    setError('');
    try {
      await (role === 'praktikan' ? addSinglePraktikan : addSingleAsprak)(kelas.id, user.uid);
      void notifyClassJoined({ uids: [user.uid], role, className: kelas.kode });
      await refreshMembers();
      setNotice(`${user.nama || user.email} ditambahkan ke ${kelas.kode}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Gagal menambahkan ${label.toLowerCase()}.`);
    } finally {
      setSavingUid(null);
    }
  }

  return (
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Tutup" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 22 }]}>
        <View style={styles.handle} />
        <View style={styles.headerRow}>
          <Text style={styles.title} accessibilityRole="header">
            Tambah {label}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Bulk insert ${label.toLowerCase()}`}
            onPress={onBulk}
            style={({ pressed }) => [styles.bulk, pressed && styles.pressed]}
          >
            <Text style={styles.bulkText}>Bulk</Text>
          </Pressable>
        </View>

        <View style={styles.searchRow}>
          <SearchField value={search} onChangeText={setSearch} placeholder="Cari nama, NIM, atau email" />
        </View>

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {users === null ? (
          <EmptyNote text="Memuat daftar akun..." />
        ) : candidates.length === 0 ? (
          <EmptyNote text={search ? 'Tidak ada akun yang cocok' : `Belum ada akun ${label}`} />
        ) : (
          <ScrollView style={styles.list} contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled">
            {candidates.map((user) => {
              const status = availability.get(user.uid) ?? 'ok';
              return (
                <View key={user.uid} style={styles.row}>
                  <View style={styles.avatar}>
                    <FigmaIcon name="profile" size={20} color={C.grey} />
                  </View>
                  <View style={styles.rowText}>
                    <Text style={styles.name} numberOfLines={1}>
                      {user.nama || user.email}
                    </Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {user.nim ? `NIM: ${user.nim}` : user.email}
                    </Text>
                  </View>
                  {status === 'here' ? (
                    <Text style={styles.state}>Terdaftar</Text>
                  ) : status === 'other' ? (
                    <Text style={styles.state}>Kelas lain</Text>
                  ) : savingUid === user.uid ? (
                    <ActivityIndicator color={C.accent} style={styles.spinner} />
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Tambah ${user.nama || user.email}`}
                      disabled={savingUid !== null}
                      onPress={() => void add(user)}
                      style={({ pressed }) => [styles.addButton, (pressed || savingUid !== null) && styles.pressed]}
                    >
                      <Text style={styles.addText}>Tambah</Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </ScrollView>
        )}

        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          style={({ pressed }) => [styles.done, pressed && styles.pressed]}
        >
          <Text style={styles.doneText}>Selesai</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: 'row',
  },
  backdrop: {
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: PAGE_BG,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    gap: 12,
    maxHeight: '88%',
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
  headerRow: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 22,
    letterSpacing: -1,
    paddingHorizontal: 72,
    textAlign: 'center',
  },
  bulk: {
    alignItems: 'center',
    borderColor: C.accent,
    borderRadius: 15,
    borderWidth: 1,
    height: 30,
    justifyContent: 'center',
    paddingHorizontal: 14,
    position: 'absolute',
    right: 0,
  },
  bulkText: {
    color: C.accent,
    fontFamily: FONT.semibold,
    fontSize: 12.5,
  },
  notice: {
    color: C.green,
    fontFamily: FONT.medium,
    fontSize: 12.5,
  },
  error: {
    color: C.red,
    fontFamily: FONT.medium,
    fontSize: 12.5,
  },
  list: {
    flexGrow: 0,
  },
  listContent: {
    gap: 6,
  },
  row: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 28,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 54,
    padding: 4,
    paddingRight: 10,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: C.white,
    borderColor: C.grey,
    borderRadius: 23,
    borderWidth: 1,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  rowText: {
    flex: 1,
  },
  name: {
    color: C.ink,
    fontFamily: FONT.semibold,
    fontSize: 14,
    letterSpacing: -0.4,
  },
  meta: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 12,
  },
  state: {
    color: C.muted,
    fontFamily: FONT.semibold,
    fontSize: 12,
    paddingHorizontal: 6,
  },
  spinner: {
    width: 76,
  },
  addButton: {
    alignItems: 'center',
    backgroundColor: C.accent,
    borderRadius: 17,
    height: 34,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  addText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 12.5,
  },
  done: {
    alignItems: 'center',
    backgroundColor: C.accent,
    borderRadius: 14,
    height: 46,
    justifyContent: 'center',
    marginTop: 4,
  },
  doneText: {
    color: C.white,
    fontFamily: FONT.semibold,
    fontSize: 15,
  },
  pressed: {
    opacity: 0.7,
  },
});
