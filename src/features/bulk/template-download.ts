import AsyncStorage from '@react-native-async-storage/async-storage';
import { File as ExpoFile, Paths } from 'expo-file-system';
import * as FileSystemLegacy from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import {
  ASPRAK_TEMPLATE_DEFINITION,
  buildTemplateCsv,
  buildTemplateXlsxBase64,
  buildTemplateXlsxBytes,
  CLASS_TEMPLATE_DEFINITION,
  PRAKTIKAN_TEMPLATE_DEFINITION,
} from './templates';
import type { BulkFileFormat, BulkTemplateDefinition } from './types';

const TEMPLATE_MIME_TYPES: Record<BulkFileFormat, string> = {
  csv: 'text/csv',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const TEMPLATE_IOS_UTI: Record<BulkFileFormat, string> = {
  csv: 'public.comma-separated-values-text',
  xlsx: 'org.openxmlformats.spreadsheetml.sheet',
};

const ANDROID_DOWNLOAD_DIRECTORY_KEY = '@siprak/bulk-download-directory';

export type TemplateDownloadDestination = 'browser' | 'downloads' | 'share';

export interface TemplateDownloadResult {
  fileName: string;
  format: BulkFileFormat;
  uri?: string;
  destination: TemplateDownloadDestination;
}

/**
 * Meminta akses ke folder Downloads Android. URI folder disimpan agar pengguna
 * cukup memilih folder satu kali, selama izin penyimpanan dari Android masih aktif.
 */
async function getAndroidDownloadDirectory(): Promise<string> {
  const { StorageAccessFramework } = FileSystemLegacy;
  const savedDirectoryUri = await AsyncStorage.getItem(
    ANDROID_DOWNLOAD_DIRECTORY_KEY,
  );

  if (savedDirectoryUri) {
    try {
      // Memastikan izin URI yang tersimpan masih bisa digunakan.
      await StorageAccessFramework.readDirectoryAsync(savedDirectoryUri);
      return savedDirectoryUri;
    } catch {
      await AsyncStorage.removeItem(ANDROID_DOWNLOAD_DIRECTORY_KEY);
    }
  }

  const downloadsUri = StorageAccessFramework.getUriForDirectoryInRoot('Download');
  const permission = await StorageAccessFramework.requestDirectoryPermissionsAsync(
    downloadsUri,
  );

  if (!permission.granted) {
    throw new Error(
      'Akses folder Downloads dibatalkan. Template belum berhasil disimpan.',
    );
  }

  await AsyncStorage.setItem(
    ANDROID_DOWNLOAD_DIRECTORY_KEY,
    permission.directoryUri,
  );

  return permission.directoryUri;
}

async function saveTemplateToAndroidDownloads(
  fileName: string,
  mimeType: string,
  content: string,
  encoding: 'utf8' | 'base64',
): Promise<string> {
  const { StorageAccessFramework } = FileSystemLegacy;
  const directoryUri = await getAndroidDownloadDirectory();
  const extensionIndex = fileName.lastIndexOf('.');
  const nameWithoutExtension =
    extensionIndex > -1 ? fileName.slice(0, extensionIndex) : fileName;

  const fileUri = await StorageAccessFramework.createFileAsync(
    directoryUri,
    nameWithoutExtension,
    mimeType,
  );

  try {
    await FileSystemLegacy.writeAsStringAsync(fileUri, content, { encoding });
    return fileUri;
  } catch (error) {
    // Bersihkan file kosong jika proses penulisan gagal.
    await FileSystemLegacy.deleteAsync(fileUri, { idempotent: true }).catch(
      () => undefined,
    );
    throw error;
  }
}

function triggerWebDownload(
  fileName: string,
  mimeType: string,
  payload: BlobPart,
): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('Browser tidak mendukung pengunduhan file langsung.');
  }

  const blob = new Blob([payload], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    document.body.removeChild(anchor);
    URL.revokeObjectURL(objectUrl);
  }
}

async function downloadTemplateFile(
  definition: BulkTemplateDefinition,
  format: BulkFileFormat = 'xlsx',
): Promise<TemplateDownloadResult> {
  const fileName = `${definition.fileBaseName}.${format}`;
  const mimeType = TEMPLATE_MIME_TYPES[format];

  if (Platform.OS === 'web') {
    if (format === 'csv') {
      triggerWebDownload(fileName, `${mimeType};charset=utf-8`, buildTemplateCsv(definition));
    } else {
      const bytes = buildTemplateXlsxBytes(definition);
      const bufferCopy = new Uint8Array(bytes.byteLength);
      bufferCopy.set(bytes);
      triggerWebDownload(fileName, mimeType, bufferCopy.buffer);
    }
    return { fileName, format, destination: 'browser' };
  }

  if (Platform.OS === 'android') {
    const content =
      format === 'csv'
        ? buildTemplateCsv(definition)
        : buildTemplateXlsxBase64(definition);
    const uri = await saveTemplateToAndroidDownloads(
      fileName,
      mimeType,
      content,
      format === 'csv' ? 'utf8' : 'base64',
    );

    return {
      fileName,
      format,
      uri,
      destination: 'downloads',
    };
  }

  const targetFile = new ExpoFile(Paths.cache, fileName);
  targetFile.create({ overwrite: true });

  if (format === 'csv') {
    await targetFile.write(buildTemplateCsv(definition), { encoding: 'utf8' });
  } else {
    await targetFile.write(buildTemplateXlsxBase64(definition), {
      encoding: 'base64',
    });
  }

  const sharingAvailable = await Sharing.isAvailableAsync();
  if (!sharingAvailable) {
    throw new Error(
      'Fitur berbagi/simpan file tidak tersedia di perangkat ini.',
    );
  }

  await Sharing.shareAsync(targetFile.uri, {
    dialogTitle: definition.title,
    mimeType,
    UTI: TEMPLATE_IOS_UTI[format],
  });

  return {
    fileName,
    format,
    uri: targetFile.uri,
    destination: 'share',
  };
}

/**
 * Mengunduh / membagikan file template khusus import Praktikan (FR-04).
 */
export function downloadPraktikanTemplate(
  format: BulkFileFormat = 'xlsx',
): Promise<TemplateDownloadResult> {
  return downloadTemplateFile(PRAKTIKAN_TEMPLATE_DEFINITION, format);
}

/**
 * Mengunduh / membagikan file template khusus import Asprak (FR-04).
 */
export function downloadAsprakTemplate(
  format: BulkFileFormat = 'xlsx',
): Promise<TemplateDownloadResult> {
  return downloadTemplateFile(ASPRAK_TEMPLATE_DEFINITION, format);
}

/** Mengunduh / membagikan template import Kelas. */
export function downloadClassTemplate(format: BulkFileFormat = 'xlsx'): Promise<TemplateDownloadResult> {
  return downloadTemplateFile(CLASS_TEMPLATE_DEFINITION, format);
}
