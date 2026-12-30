import { BLUEPRINT_LIMITS } from '../types';

export interface CompressedReceiptImage {
  dataUrl: string;
  mimeType: 'image/jpeg';
  sizeBytes: number;
  originalName: string;
}

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_INPUT_BYTES = 10 * 1024 * 1024; // 10 MB
const TARGET_MAX_DATA_URL_LEN = BLUEPRINT_LIMITS.proofMaxDataUrlLen - 20000; // safe margin under 220k rule cap

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const b64 = dataUrl.slice(commaIdx + 1);
  return Math.max(16, Math.round((b64.length * 3) / 4));
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('IMAGE_LOAD_FAILED'));
    };
    img.src = objectUrl;
  });
}

export async function compressReceiptImage(
  file: File,
): Promise<CompressedReceiptImage> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('UNSUPPORTED_IMAGE_TYPE');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('IMAGE_TOO_LARGE');
  }

  const img = await loadImage(file);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('IMAGE_COMPRESS_FAILED');
  }

  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 900, quality: 0.72 },
    { maxDim: 760, quality: 0.62 },
    { maxDim: 640, quality: 0.54 },
    { maxDim: 520, quality: 0.46 },
    { maxDim: 420, quality: 0.4 },
  ];

  for (const attempt of attempts) {
    const scale = Math.min(
      1,
      attempt.maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1),
    );
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', attempt.quality);
    if (dataUrl.length <= TARGET_MAX_DATA_URL_LEN) {
      return {
        dataUrl,
        mimeType: 'image/jpeg',
        sizeBytes: estimateBase64Bytes(dataUrl),
        originalName: file.name,
      };
    }
  }

  throw new Error('IMAGE_COMPRESS_FAILED');
}
