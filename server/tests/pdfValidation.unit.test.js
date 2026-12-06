import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validatePdfBuffer } from '../src/services/pdfStorage.js';
import {
  buildPdfDraftQuestions,
  normalizeTestType,
  validatePublishableTest,
} from '../src/utils/testValidation.js';
import { generateAnswerKeyPdfBuffer } from '../src/services/answerKeyExport.js';

const createMinimalValidPdf = (extraBody = '') =>
  Buffer.from(
    `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>
endobj
${extraBody}
trailer
<< /Root 1 0 R >>
%%EOF`,
    'latin1'
  );

describe('PDF Test Validation & Answer Key Unit Tests', () => {
  it('validates genuine PDF buffers and rejects spoofed, empty, oversized, corrupted, and encrypted PDFs', () => {
    const valid = createMinimalValidPdf();
    assert.deepEqual(validatePdfBuffer(valid, 1024 * 1024), { valid: true });

    const empty = validatePdfBuffer(Buffer.alloc(0), 1024 * 1024);
    assert.equal(empty.valid, false);

    const oversized = validatePdfBuffer(valid, 10);
    assert.equal(oversized.valid, false);
    assert.equal(oversized.status, 413);

    const fakeText = Buffer.from('This is plain text renamed to test.pdf and definitely long enough to exceed sixty four bytes.', 'utf8');
    assert.equal(validatePdfBuffer(fakeText, 1024 * 1024).valid, false);

    const pngHeader = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(100, 0x41),
    ]);
    assert.equal(validatePdfBuffer(pngHeader, 1024 * 1024).valid, false);

    const corrupted = Buffer.from('%PDF-1.4\nrandom garbage without structure or trailer bytes that is long enough to pass length check', 'latin1');
    assert.equal(validatePdfBuffer(corrupted, 1024 * 1024).valid, false);

    const encrypted = createMinimalValidPdf('4 0 obj\n<< /Filter /Standard /V 2 >>\nendobj\n/Encrypt 4 0 R');
    const encRes = validatePdfBuffer(encrypted, 1024 * 1024);
    assert.equal(encRes.valid, false);
    assert.match(encRes.error, /password-protected|encrypted/i);
  });

  it('supports backward-compatible testType normalization and incomplete PDF draft answer keys', () => {
    assert.equal(normalizeTestType(undefined), 'MANUAL');
    assert.equal(normalizeTestType(null), 'MANUAL');
    assert.equal(normalizeTestType('MANUAL'), 'MANUAL');
    assert.equal(normalizeTestType('PDF'), 'PDF');
    assert.equal(normalizeTestType('UNKNOWN'), null);

    const draftRes = buildPdfDraftQuestions({
      totalQuestions: 4,
      answerKey: [0, null, 2],
    });
    assert.equal(draftRes.error, undefined);
    assert.equal(draftRes.sanitized.length, 4);
    assert.equal(draftRes.sanitized[0].correctOptionIndex, 0);
    assert.equal(draftRes.sanitized[1].correctOptionIndex, null);
    assert.equal(draftRes.sanitized[2].correctOptionIndex, 2);
    assert.equal(draftRes.sanitized[3].correctOptionIndex, null);

    const badAnsRes = buildPdfDraftQuestions({
      totalQuestions: 2,
      answerKey: [0, 5],
    });
    assert.ok(badAnsRes.error);
  });

  it('requires PDF file and complete answer key before publishing PDF tests while preserving MANUAL rules', () => {
    const missingPdfErr = validatePublishableTest({
      title: 'Physics Paper 1',
      durationMinutes: 45,
      testType: 'PDF',
      pdf: null,
      questions: [{ correctOptionIndex: 0 }],
    });
    assert.match(missingPdfErr, /upload a question paper PDF/i);

    const incompleteKeyErr = validatePublishableTest({
      title: 'Physics Paper 1',
      durationMinutes: 45,
      testType: 'PDF',
      pdf: { fileId: '507f1f77bcf86cd799439011' },
      questions: [{ correctOptionIndex: 0 }, { correctOptionIndex: null }, { correctOptionIndex: 2 }],
    });
    assert.match(incompleteKeyErr, /Q2/);

    const validPdfErr = validatePublishableTest({
      title: 'Physics Paper 1',
      durationMinutes: 45,
      testType: 'PDF',
      pdf: { fileId: '507f1f77bcf86cd799439011' },
      questions: [{ correctOptionIndex: 0 }, { correctOptionIndex: 1 }, { correctOptionIndex: 2 }],
    });
    assert.equal(validPdfErr, null);

    // Legacy manual test without testType field
    const legacyManualOk = validatePublishableTest({
      title: 'Legacy Manual Test',
      durationMinutes: 20,
      questions: [
        {
          text: '2+2?',
          options: ['1', '2', '3', '4'],
          correctOptionIndex: 3,
        },
      ],
    });
    assert.equal(legacyManualOk, null);
  });

  it('generates compact Answer Key PDF for PDF-based tests', async () => {
    const questions = Array.from({ length: 24 }, (_, idx) => ({
      text: '',
      options: ['A', 'B', 'C', 'D'],
      correctOptionIndex: idx % 4,
    }));

    const buf = await generateAnswerKeyPdfBuffer({
      test: {
        title: 'Chemistry Mock Paper',
        subject: 'Chemistry',
        durationMinutes: 60,
        status: 'published',
        testType: 'PDF',
        pdf: { originalName: 'chemistry-paper.pdf' },
        questions,
      },
      classroom: { name: 'Class 12B', subject: 'Chemistry' },
    });

    assert.ok(buf.subarray(0, 5).toString('utf8') === '%PDF-');
    assert.ok(buf.length > 1000);
  });
});
