import type {
  LeaveAiSentiment,
  LeaveAiSentimentResult,
} from '@/features/praktikan/types';

declare const require: (path: string) => unknown;

interface SentimentPrediction {
  label: string | null;
  status: string;
  scores: number[] | null;
  scoreType: string;
  experimental: boolean;
}

interface SentimentModule {
  createSentimentClassifier: (
    model: Record<string, unknown>,
  ) => (text: string) => SentimentPrediction;
}

const VALID_SENTIMENTS = new Set<LeaveAiSentiment>([
  'positif',
  'netral',
  'negatif',
]);

let predictSentiment: ((text: string) => SentimentPrediction) | null = null;
let initializationError: string | null = null;

/**
 * Memuat model EDOM dan membuat fungsi prediksi sentimen.
 * Model dijalankan secara lokal tanpa API atau koneksi internet.
 */
try {
  const sentimentModule = require(
    '../../../../ai/sentiment.js',
  ) as SentimentModule;

  const sentimentModel = require(
    '../../../../ai/model-edom.json',
  ) as Record<string, unknown>;

  predictSentiment = sentimentModule.createSentimentClassifier(
    sentimentModel,
  );
} catch {
  initializationError =
    'Model analisis sentimen gagal dimuat.';
}

/**
 * Memeriksa apakah label merupakan sentimen yang diizinkan.
 */
function isValidSentiment(value: string): value is LeaveAiSentiment {
  return VALID_SENTIMENTS.has(value as LeaveAiSentiment);
}

/**
 * Menganalisis sentimen alasan izin menggunakan model EDOM.
 *
 * Model menghasilkan positif, netral, atau negatif.
 * Jika teks tidak dikenali atau model gagal, hasilnya null.
 * Kegagalan analisis tidak boleh menghalangi pengajuan izin.
 */
export function analyzeLeaveSentiment(
  alasan: string,
): LeaveAiSentimentResult {
  const trimmedReason =
    typeof alasan === 'string' ? alasan.trim() : '';

  if (!trimmedReason) {
    return {
      ok: false,
      sentiment: null,
      reason: 'Alasan izin kosong dan tidak dapat dianalisis.',
    };
  }

  if (!predictSentiment) {
    return {
      ok: false,
      sentiment: null,
      reason:
        initializationError ??
        'Model analisis sentimen tidak tersedia.',
    };
  }

  try {
    const prediction = predictSentiment(trimmedReason);

    if (prediction.label === null) {
      return {
        ok: false,
        sentiment: null,
        reason:
          prediction.status === 'empty_input'
            ? 'Teks alasan izin kosong.'
            : 'Model tidak menemukan kata yang dikenali untuk analisis sentimen.',
      };
    }

    const sentiment = prediction.label.trim().toLowerCase();

    if (!isValidSentiment(sentiment)) {
      return {
        ok: false,
        sentiment: null,
        reason: 'Model menghasilkan label sentimen yang tidak valid.',
      };
    }

    return {
      ok: true,
      sentiment,
      reason: null,
    };
  } catch {
    return {
      ok: false,
      sentiment: null,
      reason: 'Terjadi kesalahan saat menganalisis sentimen alasan izin.',
    };
  }
}
