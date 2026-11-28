import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getStorage } from 'firebase-admin/storage';
import { MEDIA_CONSTRAINTS } from '../../domain/constants.ts';
import { getFirebaseAdminApp, loadFirebaseAppletConfig } from '../firebaseAdmin.ts';

export class MediaValidationError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
  }
}

const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
const SAFE_SEGMENT_RE = /^[a-zA-Z0-9_-]{3,128}$/;

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

function verifyMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;

  switch (mimeType) {
    case 'image/jpeg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/png':
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case 'image/webp':
      return (
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case 'video/mp4':
      return buffer.subarray(4, 8).toString('ascii') === 'ftyp';
    case 'video/webm':
      return (
        buffer[0] === 0x1a &&
        buffer[1] === 0x45 &&
        buffer[2] === 0xdf &&
        buffer[3] === 0xa3
      );
    default:
      return false;
  }
}

function sanitizeBaseName(originalName: string): string {
  const base = path.basename(originalName, path.extname(originalName));
  const cleaned = base.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 40);
  return cleaned.length >= 2 ? cleaned : 'media';
}

export interface StoreMediaInput {
  businessId: string;
  fileName: string;
  mimeType: string;
  base64Content: string;
}

export interface StoredMediaResult {
  mediaKind: 'IMAGE' | 'VIDEO';
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  publicUrl: string;
  provider: 'CLOUD_STORAGE' | 'LOCAL_CONFINED';
}

export async function validateAndStoreMedia(input: StoreMediaInput): Promise<StoredMediaResult> {
  if (!SAFE_SEGMENT_RE.test(input.businessId)) {
    throw new MediaValidationError('INVALID_BUSINESS_ID', 'معرف النشاط التجاري غير صالح.');
  }

  if (input.fileName.includes('..') || input.fileName.includes('/') || input.fileName.includes('\\')) {
    throw new MediaValidationError(
      'INVALID_FILENAME',
      'اسم الملف يحتوي على مسارات أو محارف غير مسموح بها.'
    );
  }

  const isImage = (MEDIA_CONSTRAINTS.allowedImageMimeTypes as readonly string[]).includes(
    input.mimeType
  );
  const isVideo = (MEDIA_CONSTRAINTS.allowedVideoMimeTypes as readonly string[]).includes(
    input.mimeType
  );

  if (!isImage && !isVideo) {
    throw new MediaValidationError(
      'UNSUPPORTED_MEDIA_TYPE',
      'نوع الملف غير مدعوم. يُسمح فقط بـ JPEG / PNG / WebP / MP4 / WebM.'
    );
  }

  const cleanedBase64 = input.base64Content.replace(/^data:[a-zA-Z0-9/+.-]+;base64,/, '');
  const buffer = Buffer.from(cleanedBase64, 'base64');

  if (buffer.length === 0) {
    throw new MediaValidationError('EMPTY_MEDIA_FILE', 'الملف المرفوع فارغ أو تالف.');
  }

  const maxAllowed = isImage
    ? MEDIA_CONSTRAINTS.maxImageSizeBytes
    : MEDIA_CONSTRAINTS.maxVideoSizeBytes;

  if (buffer.length > maxAllowed) {
    throw new MediaValidationError(
      'MEDIA_TOO_LARGE',
      isImage
        ? 'حجم الصورة يتجاوز الحد الأقصى المسموح به (5 ميجابايت).'
        : 'حجم الفيديو يتجاوز الحد الأقصى المسموح به (50 ميجابايت).'
    );
  }

  if (!verifyMagicBytes(buffer, input.mimeType)) {
    throw new MediaValidationError(
      'MAGIC_BYTES_MISMATCH',
      'توقيع الملف الفعلي لا يطابق نوع MIME المعلن عنه.'
    );
  }

  const ext = MIME_TO_EXT[input.mimeType];
  const safeFileName = `${sanitizeBaseName(input.fileName)}_${crypto.randomUUID().slice(0, 10)}.${ext}`;
  const relativePath = `${input.businessId}/${safeFileName}`;

  if (process.env.ADMIN_STORAGE_ENABLED === 'true') {
    const config = loadFirebaseAppletConfig();
    if (config.storageBucket) {
      const bucket = getStorage(getFirebaseAdminApp()).bucket(config.storageBucket);
      const storagePath = `businesses/${relativePath}`;
      const file = bucket.file(storagePath);
      await file.save(buffer, {
        contentType: input.mimeType,
        resumable: false,
      });
      return {
        mediaKind: isImage ? 'IMAGE' : 'VIDEO',
        mimeType: input.mimeType,
        sizeBytes: buffer.length,
        storagePath,
        publicUrl: `https://storage.googleapis.com/${config.storageBucket}/${storagePath}`,
        provider: 'CLOUD_STORAGE',
      };
    }
  }

  const businessDir = path.resolve(UPLOADS_ROOT, input.businessId);
  if (!businessDir.startsWith(`${UPLOADS_ROOT}${path.sep}`)) {
    throw new MediaValidationError('PATH_TRAVERSAL_BLOCKED', 'محاولة خروج عن مسار التخزين المسموح.');
  }

  await fs.mkdir(businessDir, { recursive: true });
  const absoluteFile = path.resolve(businessDir, safeFileName);
  if (!absoluteFile.startsWith(`${businessDir}${path.sep}`)) {
    throw new MediaValidationError('PATH_TRAVERSAL_BLOCKED', 'مسار ملف غير آمن.');
  }

  await fs.writeFile(absoluteFile, buffer);

  return {
    mediaKind: isImage ? 'IMAGE' : 'VIDEO',
    mimeType: input.mimeType,
    sizeBytes: buffer.length,
    storagePath: relativePath,
    publicUrl: `/api/v1/media/files/${input.businessId}/${safeFileName}`,
    provider: 'LOCAL_CONFINED',
  };
}

export function resolveConfinedMediaFilePath(businessId: string, fileName: string): string | null {
  if (!SAFE_SEGMENT_RE.test(businessId)) return null;
  if (!/^[a-zA-Z0-9_.-]{3,128}$/.test(fileName) || fileName.includes('..')) return null;

  const businessDir = path.resolve(UPLOADS_ROOT, businessId);
  if (!businessDir.startsWith(`${UPLOADS_ROOT}${path.sep}`)) return null;

  const target = path.resolve(businessDir, fileName);
  if (!target.startsWith(`${businessDir}${path.sep}`)) return null;

  return target;
}

export async function deleteStoredMediaFile(storagePath: string): Promise<void> {
  if (process.env.ADMIN_STORAGE_ENABLED === 'true' && storagePath.startsWith('businesses/')) {
    const config = loadFirebaseAppletConfig();
    if (config.storageBucket) {
      const bucket = getStorage(getFirebaseAdminApp()).bucket(config.storageBucket);
      await bucket.file(storagePath).delete({ ignoreNotFound: true });
      return;
    }
  }

  const parts = storagePath.split('/');
  if (parts.length !== 2) return;
  const resolved = resolveConfinedMediaFilePath(parts[0], parts[1]);
  if (!resolved) return;
  await fs.unlink(resolved).catch(() => {});
}
