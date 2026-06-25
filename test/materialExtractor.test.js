const assert = require('node:assert/strict');
const test = require('node:test');
const { buildMaterialContext, extractPptxTextFromBuffer } = require('../src/context/material');

test('builds bounded structured context for mixed training material files', async () => {
  const warnings = [];
  const result = await buildMaterialContext({
    fileIds: ['text-file', 'pdf-file', 'ppt-file'],
    driveReader: {
      async getFileMetadata(fileId) {
        const files = {
          'text-file': { id: 'text-file', name: 'notes.md', mimeType: 'text/markdown' },
          'pdf-file': { id: 'pdf-file', name: 'large.pdf', mimeType: 'application/pdf' },
          'ppt-file': { id: 'ppt-file', name: 'legacy.ppt', mimeType: 'application/vnd.ms-powerpoint' }
        };
        return files[fileId];
      },
      async readFileText(file) {
        assert.equal(file.id, 'text-file');
        return 'A'.repeat(120);
      }
    },
    maxChars: 80,
    warnings
  });

  assert.match(result, /MATERI TRAINING FILE 1/);
  assert.match(result, /file_name: notes\.md/);
  assert.match(result, /extraction_status: extracted_text_truncated/);
  assert.match(result, /MATERI TRAINING FILE 2/);
  assert.match(result, /extraction_status: metadata_only/);
  assert.match(result, /reason: PDF extraction is disabled/);
  assert.match(result, /MATERI TRAINING FILE 3/);
  assert.match(result, /reason: Legacy PPT extraction is unsupported/);
  assert.equal(result.length <= 1400, true);
  assert.equal(warnings.length, 3);
});

test('extracts text from a minimal PPTX buffer without external dependencies', async () => {
  const pptxBuffer = createZip([
    {
      name: 'ppt/slides/slide1.xml',
      content: '<a:t>Slide One</a:t><a:t>Training Material</a:t>'
    },
    {
      name: 'ppt/slides/slide2.xml',
      content: '<a:t>Second Slide</a:t>'
    }
  ]);

  const text = await extractPptxTextFromBuffer(pptxBuffer);

  assert.match(text, /Slide One/);
  assert.match(text, /Training Material/);
  assert.match(text, /Second Slide/);
});

function createZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const content = Buffer.from(entry.content, 'utf8');
    const crc = crc32(content);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(content.length, 18);
    localHeader.writeUInt32LE(content.length, 22);
    localHeader.writeUInt16LE(name.length, 26);
    localParts.push(localHeader, name, content);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(content.length, 20);
    centralHeader.writeUInt32LE(content.length, 24);
    centralHeader.writeUInt16LE(name.length, 28);
    centralHeader.writeUInt32LE(offset, 42);
    centralParts.push(centralHeader, name);

    offset += localHeader.length + name.length + content.length;
  }

  const centralOffset = offset;
  const central = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(centralOffset, 16);

  return Buffer.concat([...localParts, central, end]);
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}
