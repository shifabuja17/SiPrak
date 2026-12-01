import { StyleSheet } from 'react-native';

import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';

/**
 * Gaya bersama modal bawah (bottom sheet) SiPrak: latar abu-abu muda, sudut atas 28,
 * pegangan abu-abu, judul tebal di tengah, dan tombol Batal (putih) / aksi (oranye
 * atau merah untuk aksi berbahaya).
 */

export const SHEET_COLORS = {
  ink: '#000000',
  accent: '#F47321',
  red: '#FF383C',
  green: '#34C759',
  muted: '#8E8E93',
  grey: '#C7C7CC',
  white: '#FFFFFF',
};

const C = SHEET_COLORS;

export const sheetStyles = StyleSheet.create({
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
    paddingBottom: 22,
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
    fontSize: 13.5,
    letterSpacing: -0.2,
    lineHeight: 19,
    textAlign: 'center',
  },
  /** Kartu putih untuk ringkasan isi (mis. info sesi yang akan dibuka). */
  card: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 18,
    borderWidth: 1,
    gap: 3,
    padding: 14,
  },
  cardTitle: {
    color: C.ink,
    fontFamily: FONT.bold,
    fontSize: 14,
    letterSpacing: -0.3,
  },
  cardText: {
    color: C.accent,
    fontFamily: FONT.medium,
    fontSize: 12.5,
  },
  label: {
    color: C.ink,
    fontFamily: FONT.semibold,
    fontSize: 13,
    marginTop: 4,
  },
  required: {
    color: C.red,
  },
  hint: {
    color: C.muted,
    fontFamily: FONT.regular,
    fontSize: 11.5,
    lineHeight: 16,
  },
  error: {
    color: C.red,
    fontFamily: FONT.medium,
    fontSize: 12.5,
    lineHeight: 17,
  },
  errorBox: {
    backgroundColor: CARD_BG,
    borderColor: C.red,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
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
  danger: {
    backgroundColor: C.red,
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
  disabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.7,
  },
});
