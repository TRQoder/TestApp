import mongoose from 'mongoose';
import { Readable } from 'node:stream';
import { env } from '../config/env.js';

const PDF_BUCKET_NAME = 'questionPapers';

const getBucket = () => {
  const db = mongoose.connection?.db;
  if (!db) {
    throw new Error('Database connection is not ready');
  }
  return new mongoose.mongo.GridFSBucket(db, { bucketName: PDF_BUCKET_NAME });
};

export const sanitizePdfFilename = (rawName, fallback = 'question-paper.pdf') => {
  const base = String(rawName || '')
    .split(/[/\\]/)
    .pop()
    .replace(/["\r\n]/g, '')
    .trim();
  if (!base) return fallback;
  const cleaned = base.replace(/[^a-zA-Z0-9._ -]+/g, '-').slice(0, 120);
  if (!cleaned) return fallback;
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
};

export const validatePdfBuffer = (buffer, maxBytes = env.pdfMaxSizeBytes) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { valid: false, error: 'Uploaded PDF file is empty' };
  }

  if (buffer.length > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    return {
      valid: false,
      error: `PDF file exceeds the maximum allowed size of ${maxMb} MB`,
      status: 413,
    };
  }

  if (buffer.length < 64) {
    return { valid: false, error: 'Uploaded file is too small to be a valid PDF' };
  }

  // Strip optional UTF-8 BOM and leading whitespace in the first 1 KB
  const headerSlice = buffer
    .subarray(0, 1024)
    .toString('latin1')
    .replace(/^\u00EF\u00BB\u00BF/, '')
    .trimStart();

  if (!headerSlice.startsWith('%PDF-')) {
    return {
      valid: false,
      error: 'Invalid file format. Please upload a genuine PDF document.',
    };
  }

  // Verify basic PDF structural markers (avoid accepting fake "%PDF-" text files)
  const tailSlice = buffer.subarray(Math.max(0, buffer.length - 8192)).toString('latin1');
  const fullLatin = buffer.length <= 2 * 1024 * 1024 ? buffer.toString('latin1') : null;
  const hasEofOrObj =
    tailSlice.includes('%%EOF') ||
    tailSlice.includes('endobj') ||
    (fullLatin ? fullLatin.includes('endobj') : buffer.subarray(0, 65536).toString('latin1').includes('obj'));

  if (!hasEofOrObj) {
    return {
      valid: false,
      error: 'The uploaded PDF appears corrupted or incomplete.',
    };
  }

  // Check trailer / root region for encryption dictionary (/Encrypt n 0 R or /Encrypt<<)
  const hasEncryptionMarker =
    /\/Encrypt(?:\s+\d+\s+\d+\s+R|\s*<<)/.test(tailSlice) ||
    (fullLatin ? /\/Encrypt(?:\s+\d+\s+\d+\s+R|\s*<<)/.test(fullLatin) : false);

  if (hasEncryptionMarker) {
    return {
      valid: false,
      error: 'Password-protected or encrypted PDFs are not supported. Please upload an unlocked PDF.',
    };
  }

  return { valid: true };
};

export const uploadPdfBuffer = ({ buffer, filename, contentType = 'application/pdf', metadata = {} }) =>
  new Promise((resolve, reject) => {
    try {
      const bucket = getBucket();
      const safeName = sanitizePdfFilename(filename);
      const uploadStream = bucket.openUploadStream(safeName, {
        contentType,
        metadata: {
          ...metadata,
          originalName: safeName,
        },
      });

      uploadStream.on('error', reject);
      uploadStream.on('finish', () => {
        resolve({
          fileId: uploadStream.id,
          filename: safeName,
          mimeType: contentType,
          sizeBytes: buffer.length,
        });
      });

      Readable.from(buffer).pipe(uploadStream);
    } catch (err) {
      reject(err);
    }
  });

export const getPdfFileInfo = async (fileId) => {
  if (!fileId || !mongoose.isValidObjectId(fileId)) {
    return null;
  }
  const bucket = getBucket();
  const objectId = new mongoose.Types.ObjectId(fileId);
  const files = await bucket.find({ _id: objectId }).limit(1).toArray();
  return files[0] || null;
};

export const openPdfDownloadStream = (fileId) => {
  const bucket = getBucket();
  const objectId = new mongoose.Types.ObjectId(fileId);
  return bucket.openDownloadStream(objectId);
};

export const deletePdfFile = async (fileId) => {
  if (!fileId || !mongoose.isValidObjectId(fileId)) {
    return false;
  }
  try {
    const bucket = getBucket();
    const objectId = new mongoose.Types.ObjectId(fileId);
    await bucket.delete(objectId);
    return true;
  } catch (err) {
    if (err?.message && err.message.toLowerCase().includes('file not found')) {
      return false;
    }
    throw err;
  }
};
