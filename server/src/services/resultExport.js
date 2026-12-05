import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

export const formatISTReportDate = (value = new Date()) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const formatted = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  return `${formatted} IST`;
};

export const formatExportDuration = (seconds) => {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const totalSecs = Math.round(seconds);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
};

export const slugifyFilename = (name, fallback = 'report') => {
  const cleaned = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return cleaned || fallback;
};

const drawPdfTableHeader = (doc, columns, startY) => {
  doc.save();
  doc.rect(45, startY, doc.page.width - 90, 22).fill('#4338CA');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9);

  let x = 45;
  for (const col of columns) {
    doc.text(col.label, x + 5, startY + 6, {
      width: col.width - 10,
      align: col.align || 'left',
      lineBreak: false,
      ellipsis: true,
    });
    x += col.width;
  }
  doc.restore();
  return startY + 22;
};

export const generateResultsPdfBuffer = ({
  test,
  classroom,
  rankingData,
  generatedAt = new Date(),
}) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 45,
      bufferPages: true,
      info: {
        Title: `${test.title || 'Test'} - Results Report`,
        Author: 'ClassTest',
      },
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - 90;
    const subjectText = test.subject || classroom?.subject || 'General';
    const classroomText = classroom?.name || 'Classroom';
    const maxMarks = Array.isArray(test.questions) ? test.questions.length : 0;
    const totalParticipants = rankingData.summary.submittedCount;
    const avgScoreLabel =
      rankingData.summary.averageScore !== null
        ? `${rankingData.summary.averageScore} / ${maxMarks} (${rankingData.summary.averagePercentage}%)`
        : '—';
    const statusLabel =
      rankingData.rankingStatus === 'final'
        ? 'Final Rankings (Test Closed)'
        : 'Provisional Rankings (Test Open)';

    // Header band
    doc.fillColor('#4338CA').font('Helvetica-Bold').fontSize(10).text('CLASSTEST · TEST RESULTS REPORT');
    doc.moveDown(0.25);
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(18).text(test.title || 'Test Results', {
      width: pageWidth,
    });
    doc.moveDown(0.2);
    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(10)
      .text(`${classroomText}  |  Subject: ${subjectText}  |  Generated: ${formatISTReportDate(generatedAt)}`);

    doc.moveDown(0.6);

    // Metadata summary box
    const boxTop = doc.y;
    doc.save();
    doc.roundedRect(45, boxTop, pageWidth, 58, 6).fillAndStroke('#F8FAFC', '#E2E8F0');
    doc.restore();

    const colW = pageWidth / 4;
    const drawStat = (idx, label, value) => {
      const sx = 45 + idx * colW + 10;
      doc.fillColor('#64748B').font('Helvetica').fontSize(8).text(label, sx, boxTop + 10, {
        width: colW - 16,
      });
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(11).text(value, sx, boxTop + 24, {
        width: colW - 16,
      });
    };

    drawStat(0, 'TOTAL PARTICIPANTS', String(totalParticipants));
    drawStat(1, 'MAXIMUM MARKS', String(maxMarks));
    drawStat(2, 'AVERAGE SCORE', avgScoreLabel);
    drawStat(3, 'RANKING STATUS', rankingData.rankingStatus === 'final' ? 'Final' : 'Provisional');

    doc.y = boxTop + 66;
    doc
      .fillColor(rankingData.rankingStatus === 'final' ? '#166534' : '#92400E')
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(`Status: ${statusLabel}`);
    doc.moveDown(0.6);

    const rows = rankingData.leaderboard || [];
    if (rows.length === 0) {
      doc
        .fillColor('#475569')
        .font('Helvetica')
        .fontSize(11)
        .text('No students have completed this test yet.');
    } else {
      // Total width = 505pt (A4 width 595.28 - 90 margins)
      const columns = [
        { label: 'Rank', width: 42, align: 'left' },
        { label: 'Student Name', width: 148, align: 'left' },
        { label: 'Obtained', width: 58, align: 'right' },
        { label: 'Total', width: 45, align: 'right' },
        { label: '%', width: 52, align: 'right' },
        { label: 'Correct', width: 50, align: 'right' },
        { label: 'Incorrect', width: 52, align: 'right' },
        { label: 'Time Taken', width: 58, align: 'right' },
      ];

      let y = drawPdfTableHeader(doc, columns, doc.y);
      const bottomLimit = doc.page.height - 55;
      const rowHeight = 20;

      rows.forEach((entry, idx) => {
        if (y + rowHeight > bottomLimit) {
          doc.addPage();
          y = drawPdfTableHeader(doc, columns, 45);
        }

        if (idx % 2 === 1) {
          doc.save();
          doc.rect(45, y, pageWidth, rowHeight).fill('#F8FAFC');
          doc.restore();
        }

        doc.save();
        doc
          .moveTo(45, y + rowHeight)
          .lineTo(45 + pageWidth, y + rowHeight)
          .strokeColor('#E2E8F0')
          .lineWidth(0.5)
          .stroke();
        doc.restore();

        const values = [
          `#${entry.rank}`,
          entry.studentName || 'Student',
          String(entry.score),
          String(entry.totalMarks),
          `${entry.percentage}%`,
          String(entry.correctCount),
          String(entry.incorrectCount),
          formatExportDuration(entry.timeTakenSeconds),
        ];

        doc.fillColor('#0F172A').font(entry.rank <= 3 ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);
        let x = 45;
        columns.forEach((col, cIdx) => {
          doc.text(values[cIdx], x + 5, y + 6, {
            width: col.width - 10,
            align: col.align,
            lineBreak: false,
            ellipsis: true,
          });
          x += col.width;
        });

        y += rowHeight;
      });
    }

    // Add page numbers across all buffered pages
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      const footerY = doc.page.height - 32;
      doc
        .fillColor('#64748B')
        .font('Helvetica')
        .fontSize(8)
        .text(
          `${test.title || 'Test'} · Page ${i + 1} of ${range.count}`,
          45,
          footerY,
          { width: pageWidth, align: 'center', lineBreak: false }
        );
    }

    doc.end();
  });

export const generateResultsExcelBuffer = async ({
  test,
  classroom,
  rankingData,
  generatedAt = new Date(),
}) => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ClassTest';
  workbook.created = generatedAt;

  const sheet = workbook.addWorksheet('Rank-wise Results', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  sheet.columns = [
    { header: 'Rank', key: 'rank', width: 10 },
    { header: 'Student Name', key: 'studentName', width: 28 },
    { header: 'Obtained Marks', key: 'obtainedMarks', width: 16 },
    { header: 'Total Marks', key: 'totalMarks', width: 14 },
    { header: 'Percentage', key: 'percentage', width: 14 },
    { header: 'Correct Answers', key: 'correctAnswers', width: 17 },
    { header: 'Incorrect Answers', key: 'incorrectAnswers', width: 18 },
    { header: 'Time Taken', key: 'timeTaken', width: 15 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4338CA' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  const rows = rankingData.leaderboard || [];
  rows.forEach((entry, idx) => {
    const row = sheet.addRow({
      rank: Number(entry.rank),
      studentName: entry.studentName || 'Student',
      obtainedMarks: Number(entry.score),
      totalMarks: Number(entry.totalMarks),
      percentage: Number(entry.percentage),
      correctAnswers: Number(entry.correctCount),
      incorrectAnswers: Number(entry.incorrectCount),
      timeTaken: formatExportDuration(entry.timeTakenSeconds),
    });

    row.height = 20;
    const isEven = idx % 2 === 1;
    row.eachCell((cell, colNumber) => {
      if (isEven) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber === 2 ? 'left' : colNumber === 8 ? 'right' : 'center',
      };
      cell.border = {
        bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } },
      };
    });

    row.getCell('percentage').numFmt = '0.00';
  });

  sheet.autoFilter = {
    from: 'A1',
    to: `H${Math.max(1, rows.length + 1)}`,
  };

  // Second worksheet with test metadata
  const metaSheet = workbook.addWorksheet('Report Summary');
  metaSheet.columns = [
    { header: 'Field', key: 'field', width: 24 },
    { header: 'Value', key: 'value', width: 42 },
  ];
  const metaHeader = metaSheet.getRow(1);
  metaHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  metaHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4338CA' } };

  const maxMarks = Array.isArray(test.questions) ? test.questions.length : 0;
  metaSheet.addRows([
    { field: 'Test Title', value: test.title || '' },
    { field: 'Classroom', value: classroom?.name || '' },
    { field: 'Subject', value: test.subject || classroom?.subject || 'General' },
    { field: 'Total Participants', value: Number(rankingData.summary.submittedCount) },
    { field: 'Maximum Marks', value: Number(maxMarks) },
    {
      field: 'Average Score',
      value:
        rankingData.summary.averageScore !== null ? Number(rankingData.summary.averageScore) : '—',
    },
    {
      field: 'Average Percentage',
      value:
        rankingData.summary.averagePercentage !== null
          ? Number(rankingData.summary.averagePercentage)
          : '—',
    },
    {
      field: 'Ranking Status',
      value: rankingData.rankingStatus === 'final' ? 'Final' : 'Provisional',
    },
    { field: 'Generated At (IST)', value: formatISTReportDate(generatedAt) },
  ]);

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
};
