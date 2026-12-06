import PDFDocument from 'pdfkit';
import { formatISTReportDate } from './resultExport.js';

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export const generateAnswerKeyPdfBuffer = ({
  test,
  classroom,
  generatedAt = new Date(),
}) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 45,
      bufferPages: true,
      info: {
        Title: `${test.title || 'Test'} - Official Answer Key`,
        Author: 'ClassTest',
      },
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - 90;
    const bottomLimit = doc.page.height - 55;
    const questions = Array.isArray(test.questions) ? test.questions : [];
    const totalQuestions = questions.length;
    const maxMarks = totalQuestions;
    const subjectText = test.subject || classroom?.subject || 'General';
    const classroomText = classroom?.name || 'Classroom';
    const isPdfTest =
      (typeof test.getNormalizedTestType === 'function'
        ? test.getNormalizedTestType()
        : test.testType) === 'PDF';

    // Header banner
    doc
      .fillColor('#4338CA')
      .font('Helvetica-Bold')
      .fontSize(10)
      .text(
        isPdfTest
          ? 'CLASSTEST · OFFICIAL ANSWER KEY (PDF TEST · TEACHER COPY)'
          : 'CLASSTEST · OFFICIAL ANSWER KEY (TEACHER COPY)'
      );
    doc.moveDown(0.25);
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(18).text(test.title || 'Answer Key', {
      width: pageWidth,
    });
    doc.moveDown(0.2);
    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(10)
      .text(
        `${classroomText}  |  Subject: ${subjectText}  |  Generated: ${formatISTReportDate(generatedAt)}`,
        { width: pageWidth }
      );

    doc.moveDown(0.6);

    // Metadata grid box
    const boxTop = doc.y;
    doc.save();
    doc.roundedRect(45, boxTop, pageWidth, 52, 6).fillAndStroke('#F8FAFC', '#E2E8F0');
    doc.restore();

    const colW = pageWidth / 4;
    const drawStat = (idx, label, value) => {
      const sx = 45 + idx * colW + 10;
      doc.fillColor('#64748B').font('Helvetica').fontSize(8).text(label, sx, boxTop + 9, {
        width: colW - 16,
      });
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(11).text(value, sx, boxTop + 23, {
        width: colW - 16,
      });
    };

    drawStat(0, 'DURATION', `${test.durationMinutes || 0} min`);
    drawStat(1, 'TOTAL QUESTIONS', String(totalQuestions));
    drawStat(2, 'MAXIMUM MARKS', String(maxMarks));
    drawStat(3, 'TEST STATUS', test.status === 'closed' ? 'Closed' : 'Published');

    doc.y = boxTop + 66;

    if (isPdfTest) {
      if (test.pdf?.originalName) {
        doc
          .fillColor('#475569')
          .font('Helvetica')
          .fontSize(9.5)
          .text(`Question Paper PDF: ${test.pdf.originalName}`, 45, doc.y, { width: pageWidth });
        doc.moveDown(0.6);
      }

      if (totalQuestions > 0) {
        doc
          .fillColor('#0F172A')
          .font('Helvetica-Bold')
          .fontSize(12)
          .text('Official Answer Key', 45, doc.y);
        doc.moveDown(0.4);

        const colsPerRow = 4;
        const cellW = pageWidth / colsPerRow;
        const cellH = 24;

        for (let i = 0; i < totalQuestions; i += colsPerRow) {
          if (doc.y + cellH > bottomLimit) {
            doc.addPage();
          }
          const rowY = doc.y;

          for (let c = 0; c < colsPerRow; c += 1) {
            const qIdx = i + c;
            const cellX = 45 + c * cellW;
            if (qIdx >= totalQuestions) break;

            const q = questions[qIdx];
            const letter = OPTION_LETTERS[q.correctOptionIndex] || '—';
            doc.save();
            doc
              .rect(cellX, rowY, cellW, cellH)
              .fillAndStroke(Math.floor(i / colsPerRow) % 2 === 0 ? '#F8FAFC' : '#FFFFFF', '#CBD5E1');
            doc.restore();

            doc
              .fillColor('#0F172A')
              .font('Helvetica-Bold')
              .fontSize(9.5)
              .text(`Q${qIdx + 1}: `, cellX + 8, rowY + 7, { continued: true });
            doc
              .fillColor('#166534')
              .font('Helvetica-Bold')
              .fontSize(9.5)
              .text(`${letter} `, { continued: true });
            doc
              .fillColor('#64748B')
              .font('Helvetica')
              .fontSize(8.5)
              .text('(1 mark)');
          }

          doc.y = rowY + cellH;
        }
      }
    } else {
      // Questions & highlighted answers (Manual MCQ tests)
      questions.forEach((question, qIndex) => {
      const qNum = qIndex + 1;
      const options = Array.isArray(question.options) ? question.options : [];
      const correctIdx = Number.isInteger(question.correctOptionIndex)
        ? question.correctOptionIndex
        : -1;
      const explanationText =
        typeof question.explanation === 'string' && question.explanation.trim()
          ? question.explanation.trim()
          : '';

      // Estimate full question block height so we don't split across pages mid-question
      doc.font('Helvetica-Bold').fontSize(10.5);
      const promptHeight = doc.heightOfString(`Q${qNum}. ${question.text || ''}`, {
        width: pageWidth - 78,
      });

      doc.font('Helvetica').fontSize(9.5);
      let optionsHeight = 0;
      const measuredOptions = options.map((opt, optIdx) => {
        const letter = OPTION_LETTERS[optIdx] || String(optIdx + 1);
        const isCorrect = optIdx === correctIdx;
        const label = isCorrect ? `${letter}. ${opt}  [Correct]` : `${letter}. ${opt}`;
        const h = doc.heightOfString(label, { width: pageWidth - 36 });
        const rowH = Math.max(18, h + 7);
        optionsHeight += rowH + 3;
        return { opt, letter, isCorrect, label, rowH };
      });

      let expHeight = 0;
      if (explanationText) {
        doc.font('Helvetica').fontSize(9);
        expHeight =
          doc.heightOfString(`Explanation: ${explanationText}`, { width: pageWidth - 28 }) + 14;
      }

      const cardHeight = 14 + promptHeight + 8 + optionsHeight + expHeight + 8;

      if (doc.y + cardHeight > bottomLimit) {
        doc.addPage();
      }

      const cardTop = doc.y;
      doc.save();
      doc
        .roundedRect(45, cardTop, pageWidth, cardHeight, 5)
        .fillAndStroke('#FFFFFF', '#E2E8F0');
      doc.restore();

      // Question text + marks badge
      doc
        .fillColor('#0F172A')
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .text(`Q${qNum}. ${question.text || ''}`, 55, cardTop + 10, {
          width: pageWidth - 82,
        });

      doc.save();
      doc.roundedRect(45 + pageWidth - 62, cardTop + 9, 52, 16, 4).fill('#EEF2FF');
      doc
        .fillColor('#4338CA')
        .font('Helvetica-Bold')
        .fontSize(8)
        .text('1 mark', 45 + pageWidth - 62, cardTop + 13, {
          width: 52,
          align: 'center',
        });
      doc.restore();

      let optY = cardTop + 14 + promptHeight + 6;
      measuredOptions.forEach((item) => {
        if (item.isCorrect) {
          doc.save();
          doc
            .roundedRect(55, optY, pageWidth - 20, item.rowH, 4)
            .fillAndStroke('#DCFCE7', '#16A34A');
          doc.restore();
          doc
            .fillColor('#14532D')
            .font('Helvetica-Bold')
            .fontSize(9.5)
            .text(item.label, 62, optY + 4, { width: pageWidth - 36 });
        } else {
          doc.save();
          doc
            .roundedRect(55, optY, pageWidth - 20, item.rowH, 4)
            .fillAndStroke('#F8FAFC', '#E2E8F0');
          doc.restore();
          doc
            .fillColor('#334155')
            .font('Helvetica')
            .fontSize(9.5)
            .text(item.label, 62, optY + 4, { width: pageWidth - 36 });
        }
        optY += item.rowH + 3;
      });

      if (explanationText) {
        doc.save();
        doc.roundedRect(55, optY + 2, pageWidth - 20, expHeight - 6, 4).fill('#EEF2FF');
        doc
          .fillColor('#312E81')
          .font('Helvetica')
          .fontSize(9)
          .text(`Explanation: ${explanationText}`, 62, optY + 6, { width: pageWidth - 36 });
        doc.restore();
      }

      doc.y = cardTop + cardHeight + 10;
    });
    }

    // Compact Answer Reference Table at the end
    if (!isPdfTest && totalQuestions > 0) {
      if (doc.y + 85 > bottomLimit) {
        doc.addPage();
      }

      doc.moveDown(0.3);
      doc
        .fillColor('#0F172A')
        .font('Helvetica-Bold')
        .fontSize(12)
        .text('Compact Answer Reference Table', 45, doc.y);
      doc.moveDown(0.35);

      const colsPerRow = 4;
      const cellW = pageWidth / colsPerRow;
      const cellH = 22;

      for (let i = 0; i < totalQuestions; i += colsPerRow) {
        if (doc.y + cellH > bottomLimit) {
          doc.addPage();
        }
        const rowY = doc.y;

        for (let c = 0; c < colsPerRow; c += 1) {
          const qIdx = i + c;
          const cellX = 45 + c * cellW;
          if (qIdx >= totalQuestions) break;

          const q = questions[qIdx];
          const letter = OPTION_LETTERS[q.correctOptionIndex] || '—';
          doc.save();
          doc
            .rect(cellX, rowY, cellW, cellH)
            .fillAndStroke((Math.floor(i / colsPerRow) % 2 === 0) ? '#F8FAFC' : '#FFFFFF', '#CBD5E1');
          doc.restore();

          doc
            .fillColor('#0F172A')
            .font('Helvetica-Bold')
            .fontSize(9)
            .text(`Q${qIdx + 1}: `, cellX + 8, rowY + 6, { continued: true });
          doc
            .fillColor('#166534')
            .font('Helvetica-Bold')
            .fontSize(9)
            .text(`${letter} `, { continued: true });
          doc
            .fillColor('#64748B')
            .font('Helvetica')
            .fontSize(8.5)
            .text('(1 mark)');
        }

        doc.y = rowY + cellH;
      }
    }

    // Footer page numbers on all pages
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      const footerY = doc.page.height - 32;
      doc
        .fillColor('#64748B')
        .font('Helvetica')
        .fontSize(8)
        .text(
          `${test.title || 'Test'} · Answer Key · Page ${i + 1} of ${range.count}`,
          45,
          footerY,
          { width: pageWidth, align: 'center', lineBreak: false }
        );
    }

    doc.end();
  });
