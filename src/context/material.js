const zlib = require('zlib');

const DEFAULT_MATERIAL_MAX_CHARS = 12000;
const TEXT_MIME_TYPES = new Set([
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'application/vnd.google-apps.document'
]);
const PDF_MIME_TYPE = 'application/pdf';
const PPT_MIME_TYPE = 'application/vnd.ms-powerpoint';
const PPTX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

async function buildMaterialContext({
  fileIds,
  driveReader,
  maxChars = DEFAULT_MATERIAL_MAX_CHARS,
  warnings = []
}) {
  const blocks = [];
  let remainingChars = maxChars;

  for (const [index, fileId] of fileIds.entries()) {
    const metadata = await getMaterialMetadata(driveReader, fileId);
    const extraction = await extractMaterialFile({
      file: metadata,
      driveReader,
      maxChars: Math.max(0, remainingChars)
    });

    if (extraction.warning) {
      warnings.push(extraction.warning);
    }

    const block = formatMaterialBlock({
      index: index + 1,
      file: metadata,
      extraction
    });
    blocks.push(block);
    remainingChars = Math.max(0, remainingChars - extraction.text.length);
  }

  return blocks.join('\n\n');
}

async function getMaterialMetadata(driveReader, fileId) {
  if (typeof driveReader.getFileMetadata === 'function') {
    return driveReader.getFileMetadata(fileId);
  }

  return {
    id: fileId,
    name: fileId,
    mimeType: 'text/plain'
  };
}

async function extractMaterialFile({ file, driveReader, maxChars }) {
  const mimeType = file.mimeType || '';

  if (TEXT_MIME_TYPES.has(mimeType) || isLikelyTextFile(file.name)) {
    const text = await driveReader.readFileText(file);
    return boundedExtraction({
      file,
      text,
      maxChars,
      extractedStatus: 'extracted_text',
      truncatedStatus: 'extracted_text_truncated'
    });
  }

  if (mimeType === PPTX_MIME_TYPE || String(file.name || '').toLowerCase().endsWith('.pptx')) {
    const buffer = await driveReader.readFileBuffer(file);
    const text = await extractPptxTextFromBuffer(buffer);
    return boundedExtraction({
      file,
      text,
      maxChars,
      extractedStatus: 'extracted_text_from_pptx',
      truncatedStatus: 'extracted_text_from_pptx_truncated'
    });
  }

  if (mimeType === PDF_MIME_TYPE || String(file.name || '').toLowerCase().endsWith('.pdf')) {
    return metadataOnly({
      file,
      reason: 'PDF extraction is disabled to avoid sending unbounded raw file content into AI context.'
    });
  }

  if (mimeType === PPT_MIME_TYPE || String(file.name || '').toLowerCase().endsWith('.ppt')) {
    return metadataOnly({
      file,
      reason: 'Legacy PPT extraction is unsupported; upload PPTX or Google Slides for text extraction.'
    });
  }

  return metadataOnly({
    file,
    reason: `Unsupported training material MIME type: ${mimeType || 'unknown'}`
  });
}

function boundedExtraction({ file, text, maxChars, extractedStatus, truncatedStatus }) {
  const normalizedText = normalizeWhitespace(text);
  const truncated = normalizedText.length > maxChars;
  const boundedText = normalizedText.slice(0, maxChars);

  return {
    status: truncated ? truncatedStatus : extractedStatus,
    text: boundedText,
    warning: truncated
      ? `Optional Materi Training ${file.name || file.id} truncated from ${normalizedText.length} to ${maxChars} characters`
      : ''
  };
}

function metadataOnly({ file, reason }) {
  return {
    status: 'metadata_only',
    text: '',
    reason,
    warning: `Optional Materi Training ${file.name || file.id} loaded as metadata only: ${reason}`
  };
}

async function extractPptxTextFromBuffer(buffer) {
  const entries = readZipEntries(buffer);
  return entries
    .filter((entry) => /^ppt\/slides\/slide\d+\.xml$/i.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map((entry) => extractXmlText(entry.content.toString('utf8')))
    .filter(Boolean)
    .join('\n\n');
}

function readZipEntries(buffer) {
  const entries = [];
  let offset = 0;

  while (offset + 30 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const flags = buffer.readUInt16LE(offset + 6);
    const compression = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const uncompressedSize = buffer.readUInt32LE(offset + 22);
    const fileNameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + fileNameLength + extraLength;
    const dataEnd = dataStart + compressedSize;
    const name = buffer.slice(nameStart, nameStart + fileNameLength).toString('utf8');
    const compressed = buffer.slice(dataStart, dataEnd);

    if ((flags & 0x08) !== 0) {
      break;
    }

    let content;
    if (compression === 0) {
      content = compressed;
    } else if (compression === 8) {
      content = zlib.inflateRawSync(compressed);
    } else {
      content = Buffer.alloc(0);
    }

    if (uncompressedSize === 0 || content.length <= uncompressedSize || compression === 8) {
      entries.push({ name, content });
    }

    offset = dataEnd;
  }

  return entries;
}

function extractXmlText(xml) {
  return [...xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)]
    .map((match) => decodeXmlEntities(match[1]).trim())
    .filter(Boolean)
    .join('\n');
}

function formatMaterialBlock({ index, file, extraction }) {
  const lines = [
    `MATERI TRAINING FILE ${index}`,
    `file_id: ${file.id || ''}`,
    `file_name: ${file.name || ''}`,
    `mime_type: ${file.mimeType || ''}`,
    `extraction_status: ${extraction.status}`
  ];

  if (extraction.reason) {
    lines.push(`reason: ${extraction.reason}`);
  }

  if (extraction.text) {
    lines.push(`extracted_text_preview:\n${extraction.text}`);
  }

  return lines.join('\n');
}

function normalizeWhitespace(text) {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

function decodeXmlEntities(value) {
  return String(value)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function isLikelyTextFile(fileName) {
  return /\.(txt|md|csv|json)$/i.test(String(fileName || ''));
}

module.exports = {
  DEFAULT_MATERIAL_MAX_CHARS,
  buildMaterialContext,
  extractMaterialFile,
  extractPptxTextFromBuffer,
  formatMaterialBlock
};
