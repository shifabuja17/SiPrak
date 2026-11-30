import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import AssistantHeader from '@/components/common/AssistantHeader';
import PersonIcon from '@/components/common/person-icon';
import { FONT } from '@/constants/fonts';
import { classDisplayName, jadwalLabel } from '@/features/academic/mappers';
import { subscribeClassRoster, type RosterEntry } from '@/features/academic/services/roster-service';
import { useAssistantSessions } from '@/features/assistant/state/assistant-sessions-context';

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoLine}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

/** Peserta kelas yang diampu Asprak (hanya lihat; penambahan & pemindahan oleh Aslab). */
export default function ClassMembersScreen() {
  const params = useLocalSearchParams<{ classId: string }>();
  const classId = typeof params.classId === 'string' ? params.classId : '';
  const { classById, mataKuliahById, roomById, loading: contextLoading } = useAssistantSessions();
  const kelas = classById.get(classId) ?? null;

  const [roster, setRoster] = useState<RosterEntry[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!kelas) return;
    setRoster(null);
    return subscribeClassRoster(kelas.id, setRoster, (err) => setError(err.message), undefined);
  }, [kelas]);

  if (!kelas) {
    return (
      <SafeAreaView style={styles.centered} edges={['top']}>
        {contextLoading ? (
          <ActivityIndicator size="large" color="#111014" />
        ) : (
          <>
            <Text style={styles.emptyTitle}>Kelas Tidak Ditemukan</Text>
            <Text style={styles.mutedText}>Kelas ini tidak ada atau bukan kelas yang kamu ampu.</Text>
            <Pressable style={styles.primaryButton} onPress={() => router.back()}>
              <Text style={styles.primaryButtonText}>Kembali</Text>
            </Pressable>
          </>
        )}
      </SafeAreaView>
    );
  }

  const praktikan = (roster ?? []).filter((item) => item.peran === 'praktikan');
  const asprak = (roster ?? []).filter((item) => item.peran === 'asprak');

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <AssistantHeader />
        <View style={styles.pageContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Peserta {kelas.kode}</Text>
            <Text style={styles.subtitle}>Penambahan dan pemindahan peserta dilakukan oleh Aslab.</Text>
          </View>

          <View style={styles.infoList}>
            <InfoLine label="Praktikum" value={classDisplayName(mataKuliahById.get(kelas.mataKuliahId), kelas)} />
            <InfoLine label="Hari dan Waktu" value={jadwalLabel(kelas.jadwal)} />
            <InfoLine label="Ruangan" value={roomById.get(kelas.labId)?.nama ?? 'Belum diatur'} />
            <InfoLine label="Asprak" value={asprak.map((item) => item.nama).join(', ') || '-'} />
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Daftar Praktikan</Text>
            {roster ? <Text style={styles.mutedText}>{praktikan.length} orang</Text> : null}
          </View>

          {roster === null ? (
            <View style={styles.centeredContent}>
              <ActivityIndicator size="large" color="#111014" />
              <Text style={styles.mutedText}>Memuat data peserta...</Text>
            </View>
          ) : praktikan.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>Belum Ada Peserta</Text>
              <Text style={styles.mutedText}>Aslab belum menambahkan praktikan ke kelas ini.</Text>
            </View>
          ) : (
            praktikan.map((member) => (
              <View key={member.uid} style={styles.memberCard}>
                <View style={styles.memberIdentity}>
                  <View style={styles.avatar}>
                    <PersonIcon size={22} color="#111014" />
                  </View>
                  <View style={styles.memberDetails}>
                    <Text style={styles.memberName} numberOfLines={2}>
                      {member.nama}
                    </Text>
                    <Text style={styles.memberNim}>{member.nim || 'NIM belum tersedia'}</Text>
                  </View>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: '#FFFFFF', flex: 1 },
  centered: { alignItems: 'center', backgroundColor: '#FFFFFF', flex: 1, justifyContent: 'center', padding: 25, gap: 12 },
  emptyTitle: { fontFamily: FONT.extrabold, color: '#111014', fontSize: 16 },
  mutedText: { fontFamily: FONT.regular, color: '#5F5F66', fontSize: 13, lineHeight: 20, textAlign: 'center' },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#F47321',
    borderRadius: 11,
    justifyContent: 'center',
    paddingHorizontal: 15,
    paddingVertical: 13,
  },
  primaryButtonText: { fontFamily: FONT.bold, color: '#FFFFFF', fontSize: 12 },
  content: { paddingBottom: 40 },
  pageContent: { paddingHorizontal: 20, paddingTop: 16, gap: 16 },
  header: { gap: 6 },
  title: { fontFamily: FONT.extrabold, color: '#111014', fontSize: 27 },
  subtitle: { fontFamily: FONT.regular, color: '#5F5F66', fontSize: 13, lineHeight: 20 },
  infoList: { gap: 10 },
  infoLine: { gap: 2 },
  infoLabel: { fontFamily: FONT.semibold, color: '#5F5F66', fontSize: 12 },
  infoValue: { fontFamily: FONT.bold, color: '#111014', fontSize: 15 },
  errorBox: { backgroundColor: '#E00000', borderRadius: 11, padding: 12 },
  errorText: { fontFamily: FONT.regular, color: '#FFFFFF', fontSize: 12, lineHeight: 18 },
  sectionHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 5 },
  sectionTitle: { fontFamily: FONT.extrabold, color: '#111014', fontSize: 19 },
  centeredContent: { alignItems: 'center', padding: 30, gap: 10 },
  emptyCard: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    gap: 9,
    borderColor: '#8E8E93',
    borderWidth: 1,
  },
  memberCard: { backgroundColor: '#FFFFFF', borderColor: '#8E8E93', borderRadius: 26, borderWidth: 1, gap: 15, padding: 18 },
  memberIdentity: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  avatar: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    height: 48,
    justifyContent: 'center',
    width: 48,
    borderColor: '#8E8E93',
    borderWidth: 1,
  },
  memberDetails: { flex: 1, gap: 4 },
  memberName: { fontFamily: FONT.bold, color: '#111014', fontSize: 14 },
  memberNim: { fontFamily: FONT.regular, color: '#5F5F66', fontSize: 12 },
});
