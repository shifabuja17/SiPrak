import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import AssistantHeader from '@/components/common/AssistantHeader';
import { IconButton, IconButtonRow } from '@/components/common/IconButton';
import { useTabBottomSpace } from '@/components/common/tab-screen';
import { FONT } from '@/constants/fonts';
import { jadwalLabel } from '@/features/academic/mappers';
import { subscribeActiveClassMembers } from '@/features/academic/services/class-member-service';
import { useAssistantSessions } from '@/features/assistant/state/assistant-sessions-context';
import { MetaLine } from '@/features/praktikan/ui/praktikan-ui';

/**
 * Praktikum & Peserta (Asprak): kelas yang diampu beserta jadwal, ruangan, dan jumlah peserta.
 * Kelas, jadwal, dan peserta dikelola Aslab; Asprak hanya melihat.
 */
export default function AssistantClassesScreen() {
  const bottomSpace = useTabBottomSpace(40);
  const { classes, mataKuliahById, roomById, loading, error } = useAssistantSessions();
  const [counts, setCounts] = useState<Record<string, number>>({});

  const classKey = classes.map((item) => item.id).join('|');
  useEffect(() => {
    const unsubscribers = classes.map((kelas) =>
      subscribeActiveClassMembers(
        kelas.id,
        (members) => setCounts((previous) => ({ ...previous, [kelas.id]: members.length })),
        () => {},
        'praktikan',
      ),
    );
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classKey]);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomSpace }]} showsVerticalScrollIndicator={false}>
        <AssistantHeader />
        <View style={styles.pageContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Praktikum & Peserta</Text>
            <Text style={styles.subtitle}>Kelas yang kamu ampu. Kelas, jadwal, dan peserta diatur oleh Aslab.</Text>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Daftar Kelas</Text>
          </View>

          {loading ? (
            <View style={styles.centeredContent}>
              <ActivityIndicator size="large" color="#111014" />
              <Text style={styles.mutedText}>Memuat data kelas...</Text>
            </View>
          ) : classes.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>Belum Ada Kelas</Text>
              <Text style={styles.mutedText}>Kamu belum ditugaskan ke kelas mana pun. Hubungi Aslab.</Text>
            </View>
          ) : (
            classes.map((kelas) => {
              const mk = mataKuliahById.get(kelas.mataKuliahId);
              const room = roomById.get(kelas.labId);
              const count = counts[kelas.id];
              return (
                <View key={kelas.id} style={styles.classCard}>
                  <View style={styles.classInfo}>
                    <Text style={styles.className}>{kelas.kode}</Text>
                    <Text style={styles.classDescription}>{mk?.nama ?? kelas.mataKuliahId}</Text>
                  </View>
                  <View style={styles.classMeta}>
                    <MetaLine icon="time" textStyle={styles.classMetaText}>
                      {jadwalLabel(kelas.jadwal)}
                    </MetaLine>
                    <MetaLine icon="place" textStyle={styles.classMetaText}>
                      {room?.nama ?? 'Ruangan belum diatur'}
                    </MetaLine>
                    <Text style={styles.classMetaText}>
                      {count === undefined ? 'Menghitung peserta...' : `${count} praktikan`}
                    </Text>
                  </View>
                  <IconButtonRow>
                    <IconButton
                      icon="people"
                      label="Lihat peserta"
                      tone="accent"
                      onPress={() =>
                        router.push({ pathname: '/assistant/class-members/[classId]', params: { classId: kelas.id } })
                      }
                    />
                  </IconButtonRow>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: '#FFFFFF', flex: 1 },
  content: { paddingBottom: 40 },
  pageContent: { paddingHorizontal: 20, paddingTop: 16, gap: 16 },
  header: { gap: 6 },
  title: { fontFamily: FONT.extrabold, color: '#111014', fontSize: 27 },
  subtitle: { fontFamily: FONT.regular, color: '#5F5F66', fontSize: 13, lineHeight: 20 },
  errorBox: { backgroundColor: '#E00000', borderRadius: 10, padding: 12 },
  errorText: { fontFamily: FONT.regular, color: '#FFFFFF', fontSize: 12, lineHeight: 18 },
  sectionHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  sectionTitle: { fontFamily: FONT.extrabold, color: '#111014', fontSize: 19 },
  centeredContent: { alignItems: 'center', padding: 30, gap: 10 },
  emptyCard: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    gap: 8,
    borderColor: '#8E8E93',
    borderWidth: 1,
  },
  emptyTitle: { fontFamily: FONT.extrabold, color: '#111014', fontSize: 16 },
  mutedText: { fontFamily: FONT.regular, color: '#5F5F66', fontSize: 13, lineHeight: 20, textAlign: 'center' },
  classCard: { backgroundColor: '#F47321', borderRadius: 26, gap: 10, padding: 16 },
  classInfo: { gap: 4 },
  className: { fontFamily: FONT.extrabold, color: '#FFFFFF', fontSize: 18, letterSpacing: -0.3, lineHeight: 22 },
  classDescription: { fontFamily: FONT.regular, color: '#FFFFFF', fontSize: 13, lineHeight: 18 },
  classMeta: { gap: 2 },
  classMetaText: { fontFamily: FONT.regular, color: '#FFFFFF', fontSize: 13 },
});
