import { File as ExpoFile } from 'expo-file-system';
import * as Notifications from 'expo-notifications';
import { Alert, Platform } from 'react-native';

import { NOTIFICATION_CHANNEL_ID } from '@/features/notifications/types';

import type { BulkFileFormat } from './types';

const TEMPLATE_MIME_TYPES: Record<BulkFileFormat, string> = {
  csv: 'text/csv',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/**
 * Menampilkan notifikasi setelah template benar-benar tersimpan.
 * URI dan format file ikut disimpan di data notifikasi agar file bisa dibuka
 * langsung ketika notifikasi ditekan.
 */
export async function showTemplateDownloadNotification(
  fileName: string,
  fileUri: string,
  format: BulkFileFormat,
): Promise<void> {
  if (Platform.OS !== 'android' || !fileUri) return;

  try {
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Download selesai',
        body: `${fileName} berhasil disimpan di folder Downloads. Ketuk untuk membuka file.`,
        sound: 'default',
        data: {
          type: 'bulk_template_download',
          fileName,
          fileUri,
          format,
        },
      },
      trigger: {
        channelId: NOTIFICATION_CHANNEL_ID,
      },
    });
  } catch (error) {
    // Download tetap dianggap berhasil jika hanya penjadwalan notifikasi gagal.
    console.warn('Gagal menampilkan notifikasi download template:', error);
  }
}

/**
 * Membuka template dari URI Downloads saat notifikasi ditekan.
 * Mengembalikan true jika notifikasi ini memang notifikasi download template.
 */
export async function openDownloadedTemplateNotification(
  data: Record<string, unknown> | undefined,
): Promise<boolean> {
  if (data?.type !== 'bulk_template_download') return false;

  const fileUri = typeof data.fileUri === 'string' ? data.fileUri : '';
  const fileName = typeof data.fileName === 'string' ? data.fileName : 'Template';
  const format = data.format === 'csv' || data.format === 'xlsx' ? data.format : null;

  if (!fileUri || !format) {
    Alert.alert(
      'File tidak ditemukan',
      'Lokasi file tidak tersedia pada notifikasi ini. Periksa folder Downloads.',
    );
    return true;
  }

  const mimeType = TEMPLATE_MIME_TYPES[format];

  try {
    const file = new ExpoFile(fileUri);
    const canOpen = await file.canPreview({ mimeType });

    if (!canOpen) {
      Alert.alert(
        'Tidak ada aplikasi untuk membuka file',
        `${fileName} sudah tersimpan di Downloads, tetapi perangkat belum memiliki aplikasi yang mendukung format file ini.`,
      );
      return true;
    }

    await file.preview({ title: fileName, mimeType });
  } catch (error) {
    console.warn('Gagal membuka template dari notifikasi:', error);
    Alert.alert(
      'File tidak bisa dibuka',
      `${fileName} tetap tersimpan di folder Downloads. Buka file tersebut melalui aplikasi Files.`,
    );
  }

  return true;
}
