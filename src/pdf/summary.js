function flattenSummaryOutput(summaryOutput) {
  const lines = [];
  appendValue(lines, 'Summary', summaryOutput);
  return lines;
}

function appendValue(lines, label, value, depth = 0) {
  const indent = '  '.repeat(depth);
  const title = titleize(label);

  if (value == null || value === '') {
    return;
  }

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    lines.push(`${indent}${title}: ${value}`);
    return;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return;
    }
    lines.push(`${indent}${title}:`);
    for (const item of value) {
      if (typeof item === 'object' && item !== null) {
        appendValue(lines, '-', item, depth + 1);
      } else {
        lines.push(`${indent}  - ${item}`);
      }
    }
    return;
  }

  lines.push(`${indent}${title}:`);
  for (const [key, nestedValue] of Object.entries(value)) {
    appendValue(lines, key, nestedValue, depth + 1);
  }
}

function titleize(value) {
  if (value === '-') {
    return '-';
  }
  return String(value)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function generateSummaryPdfBuffer({ title, metadata = {}, summaryOutput }) {
  const textLines = [
    title || 'AI Review Summary',
    '',
    ...Object.entries(metadata)
      .filter(([, value]) => value != null && String(value).trim() !== '')
      .map(([key, value]) => `${titleize(key)}: ${value}`),
    '',
    ...flattenSummaryOutput(summaryOutput)
  ];
  const pages = paginateLines(textLines.flatMap((line) => wrapLine(line, 92)), 48);
  return buildSimplePdf(pages);
}

function wrapLine(line, maxLength) {
  const text = String(line);
  if (text.length <= maxLength) {
    return [text];
  }
  const chunks = [];
  let remaining = text;
  while (remaining.length > maxLength) {
    chunks.push(remaining.slice(0, maxLength));
    remaining = remaining.slice(maxLength);
  }
  chunks.push(remaining);
  return chunks;
}

function paginateLines(lines, perPage) {
  const pages = [];
  for (let index = 0; index < lines.length; index += perPage) {
    pages.push(lines.slice(index, index + perPage));
  }
  return pages.length > 0 ? pages : [[]];
}

function buildSimplePdf(pages) {
  const objects = [];
  const pageObjectIds = [];
  const fontObjectId = 3;

  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = null;
  objects[fontObjectId] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';

  let nextObjectId = 4;
  for (const pageLines of pages) {
    const contentObjectId = nextObjectId++;
    const pageObjectId = nextObjectId++;
    const stream = renderPageContent(pageLines);
    objects[contentObjectId] = `<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream`;
    objects[pageObjectId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontObjectId} 0 R >> >> /Contents ${contentObjectId} 0 R >>`;
    pageObjectIds.push(pageObjectId);
  }

  objects[2] = `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjectIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = Buffer.byteLength(pdf, 'utf8');
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return Buffer.from(pdf, 'utf8');
}

function renderPageContent(lines) {
  const escapedLines = lines.map((line) => escapePdfText(line));
  return [
    'BT',
    '/F1 10 Tf',
    '50 800 Td',
    '14 TL',
    ...escapedLines.map((line, index) => `${index === 0 ? '' : 'T* ' }(${line}) Tj`),
    'ET'
  ].join('\n');
}

function escapePdfText(text) {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

module.exports = {
  flattenSummaryOutput,
  generateSummaryPdfBuffer
};
