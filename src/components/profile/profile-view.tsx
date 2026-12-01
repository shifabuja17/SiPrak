import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, StatusBar, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTabBarOverlap } from '@/components/app-tabs';
import { FigmaIcon } from '@/components/common/FigmaIcon';
import LogoutAction from '@/components/common/logout-action';
import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { useAuth } from '@/context/AuthContext';
import { PraktikanLoadingState } from '@/features/praktikan/components/praktikan-state-view';
import { useFitCount } from '@/features/praktikan/hooks/use-fit-count';
import { getRoleLabel } from '@/types/user';
import { EMPTY_CARD, EMPTY_TEXT } from '@/components/common/empty-card';

/**
 * Tampilan profil bersama (Praktikan, Asprak, & Aslab) sesuai frame Figma "PROFIL PRAKTIKAN":
 * header biru dengan lingkaran CIRCLES, avatar menumpang di tepi bawah header, label
 * identitas, daftar kelas berhalaman (tombol halaman sama dengan Beranda), dan tombol keluar.
 * Halaman tidak bisa digulir; jumlah kelas per halaman menyesuaikan ruang yang tersisa.
 */

export interface ProfileClassRow {
  id: string;
  name: string;
  code?: string | null;
}

const C = {
  ink: '#000000',
  muted: '#8E8E93',
  accent: '#F47321',
  sky: '#65D0F4',
  white: '#FFFFFF',
  grey: '#C7C7CC',
};

const H_PADDING = 26;
const HEADER_HEIGHT = 220;
const DESIGN_STATUS_BAR = 62;
const AVATAR_SIZE = 100;
const ROW_HEIGHT = 37;
const ROW_GAP = 5;
/** Jarak tombol keluar ke navbar melayang (70pt di desain). */
const NAVBAR_GAP = 70;

const CIRCLES_IMAGE = require('../../../assets/icons/figma/CIRCLES.png');

export default function ProfileView({
  classes,
  loading,
  error,
  retry,
  sectionTitle,
  loadingMessage,
  emptyMessage,
}: {
  classes: ProfileClassRow[];
  loading: boolean;
  error: string | null;
  retry?: () => void;
  /** Mis. "Kelas yang Diikuti" / "Kelas yang Diampu". */
  sectionTitle: string;
  loadingMessage: string;
  emptyMessage: string;
}) {
  const { user, profile, status } = useAuth();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tabBarOverlap = useTabBarOverlap();
  const [page, setPage] = useState(0);

  const { count: pageSize, onAreaLayout, itemLayout } = useFitCount(ROW_HEIGHT, ROW_GAP, {
    fallback: 4,
    min: 1,
    resetKey: String(classes.length),
  });

  const pageCount = Math.max(1, Math.ceil(classes.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = classes.slice(currentPage * pageSize, currentPage * pageSize + pageSize);

  useEffect(() => {
    if (page > pageCount - 1) setPage(pageCount - 1);
  }, [page, pageCount]);

  if (status === 'loading') {
    return <PraktikanLoadingState fullScreen message="Memuat profil..." />;
  }

  const shift = Math.max(0, insets.top - DESIGN_STATUS_BAR);
  const headerHeight = HEADER_HEIGHT + shift;
  const nama = profile?.nama ?? '-';
  const email = profile?.email ?? user?.email ?? '-';
  const roleLabel = profile?.role ? getRoleLabel(profile.role) : '-';

  let listContent;
  if (loading && classes.length === 0) {
    listContent = <EmptyRow message={loadingMessage} />;
  } else if (error && classes.length === 0) {
    listContent = <EmptyRow message={`${error} Ketuk untuk mencoba lagi.`} onPress={retry} />;
  } else if (classes.length === 0) {
    listContent = <EmptyRow message={emptyMessage} />;
  } else {
    listContent = visible.map((item) => (
      <View key={item.id} style={styles.classRow} onLayout={itemLayout(item.id)}>
        <Text style={styles.className} numberOfLines={1}>
          {item.name}
        </Text>
        {item.code ? (
          <Text style={styles.classCode} numberOfLines={1}>
            {item.code}
          </Text>
        ) : null}
      </View>
    ));
  }

  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />

      <View style={[styles.header, { height: headerHeight }]}>
        <Image
          source={CIRCLES_IMAGE}
          contentFit="contain"
          style={[styles.circles, { height: width, top: headerHeight - width / 2, width }]}
        />
      </View>

      <View style={styles.identity}>
        <View style={styles.avatar} accessibilityElementsHidden importantForAccessibility="no">
          <FigmaIcon name="profile" size={36} color={C.grey} />
        </View>
        <Text style={styles.name} numberOfLines={1} accessibilityRole="header">
          {nama}
        </Text>
        <View style={styles.pills}>
          <View style={styles.pill}>
            <Text style={styles.pillText}>{roleLabel}</Text>
          </View>
          {/* Akun tanpa NIM (mis. Aslab) tidak menampilkan kapsul NIM. */}
          {profile?.nim ? (
            <View style={styles.pill}>
              <Text style={styles.pillText} numberOfLines={1}>
                <Text style={styles.pillLabel}>NIM: </Text>
                {profile.nim}
              </Text>
            </View>
          ) : null}
          <View style={styles.pill}>
            <Text style={styles.pillText} numberOfLines={1}>
              <Text style={styles.pillLabel}>Email: </Text>
              {email}
            </Text>
          </View>
        </View>
      </View>

      <View style={[styles.body, { paddingBottom: tabBarOverlap + NAVBAR_GAP }]}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{sectionTitle}</Text>
          {pageCount > 1 ? <Pager page={currentPage} pageCount={pageCount} onChange={setPage} /> : null}
        </View>

        <View style={styles.listArea} onLayout={onAreaLayout}>
          {listContent}
        </View>

        <LogoutAction variant="block" />
      </View>
    </View>
  );
}

function EmptyRow({ message, onPress }: { message: string; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.emptyCard, pressed && styles.pressed]}
    >
      <Text style={styles.emptyText}>{message}</Text>
    </Pressable>
  );
}

/** Tombol halaman, gaya sama dengan Beranda (kotak 30, radius 8). */
function Pager({
  page,
  pageCount,
  onChange,
}: {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
}) {
  const canPrev = page > 0;
  const canNext = page < pageCount - 1;
  return (
    <View style={styles.pager}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Halaman sebelumnya"
        accessibilityState={{ disabled: !canPrev }}
        disabled={!canPrev}
        onPress={() => onChange(page - 1)}
        style={({ pressed }) => [
          styles.pagerButton,
          canPrev ? styles.pagerActive : styles.pagerDisabled,
          pressed && styles.pressed,
        ]}
      >
        <FigmaIcon name="arrowLeft2" size={17} color={canPrev ? C.white : C.grey} />
      </Pressable>
      <View
        style={[styles.pagerButton, styles.pagerNumber]}
        accessibilityLabel={`Halaman ${page + 1} dari ${pageCount}`}
      >
        <Text style={styles.pagerNumberText}>{page + 1}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Halaman berikutnya"
        accessibilityState={{ disabled: !canNext }}
        disabled={!canNext}
        onPress={() => onChange(page + 1)}
        style={({ pressed }) => [
          styles.pagerButton,
          canNext ? styles.pagerActive : styles.pagerDisabled,
          pressed && styles.pressed,
        ]}
      >
        <FigmaIcon name="arrowRight2" size={17} color={canNext ? C.white : C.grey} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    backgroundColor: PAGE_BG,
    flex: 1,
  },
  pressed: {
    opacity: 0.75,
  },

  // Header biru 220pt, lingkaran CIRCLES berpusat di tepi bawah header.
  header: {
    backgroundColor: C.sky,
    borderBottomLeftRadius: 47,
    borderBottomRightRadius: 47,
    overflow: 'hidden',
  },
  circles: {
    left: 0,
    position: 'absolute',
  },

  // Avatar 100pt menumpang setengah di header.
  identity: {
    alignItems: 'center',
    marginTop: -AVATAR_SIZE / 2,
    paddingHorizontal: H_PADDING,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: C.grey,
    borderRadius: AVATAR_SIZE / 2,
    borderWidth: 1,
    height: AVATAR_SIZE,
    justifyContent: 'center',
    width: AVATAR_SIZE,
  },
  name: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 24,
    letterSpacing: -1,
    lineHeight: 30,
    marginTop: 12,
    textAlign: 'center',
  },
  pills: {
    alignItems: 'center',
    gap: 5,
    marginTop: 5,
  },
  pill: {
    backgroundColor: CARD_BG,
    borderColor: C.grey,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
    maxWidth: '100%',
    minHeight: 25,
    paddingHorizontal: 13,
  },
  pillText: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 12.5,
    letterSpacing: -0.3,
  },
  pillLabel: {
    fontFamily: FONT.semibold,
  },

  body: {
    flex: 1,
    paddingHorizontal: H_PADDING,
    paddingTop: 22,
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: {
    color: C.ink,
    flexShrink: 1,
    fontFamily: FONT.bold,
    fontSize: 20,
    letterSpacing: -0.8,
  },
  listArea: {
    flex: 1,
    gap: ROW_GAP,
    marginBottom: 16,
    overflow: 'hidden',
  },
  classRow: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    height: ROW_HEIGHT,
    paddingHorizontal: 15,
  },
  className: {
    color: C.ink,
    flex: 1,
    fontFamily: FONT.bold,
    fontSize: 13,
    letterSpacing: -0.4,
  },
  classCode: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 13,
    letterSpacing: -0.3,
  },
  emptyCard: {
    ...EMPTY_CARD,
    borderRadius: 12,
    paddingVertical: 12,
  },
  emptyText: {
    ...EMPTY_TEXT,
    fontSize: 12.5,
    lineHeight: 17,
  },

  pager: {
    flexDirection: 'row',
    gap: 6,
  },
  pagerButton: {
    alignItems: 'center',
    borderRadius: 8,
    height: 30,
    justifyContent: 'center',
    width: 30,
  },
  pagerActive: {
    backgroundColor: C.accent,
  },
  pagerDisabled: {
    backgroundColor: CARD_BG,
    borderColor: C.grey,
    borderWidth: 1,
  },
  pagerNumber: {
    backgroundColor: CARD_BG,
    borderColor: C.grey,
    borderWidth: 1,
  },
  pagerNumberText: {
    color: C.ink,
    fontFamily: FONT.medium,
    fontSize: 14,
  },
});
