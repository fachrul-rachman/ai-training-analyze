const assert = require('node:assert/strict');
const test = require('node:test');
const { uploadPdfToDrive } = require('../src/google/upload');

test('uploads PDF to configured Drive folder and returns view link', async () => {
  const calls = [];
  const drive = {
    files: {
      async create(request) {
        calls.push(request);
        return {
          data: {
            id: 'pdf-file-id',
            webViewLink: 'https://drive.google.com/file/d/pdf-file-id/view'
          }
        };
      }
    }
  };

  const result = await uploadPdfToDrive({
    drive,
    folderId: 'results-folder',
    fileName: 'summary.pdf',
    pdfBuffer: Buffer.from('%PDF-test')
  });

  assert.equal(calls[0].requestBody.parents[0], 'results-folder');
  assert.equal(calls[0].media.mimeType, 'application/pdf');
  assert.equal(result.fileId, 'pdf-file-id');
  assert.equal(result.webViewLink, 'https://drive.google.com/file/d/pdf-file-id/view');
});

test('uploads PDF and falls back to Drive view link when API omits webViewLink', async () => {
  const drive = {
    files: {
      async create() {
        return {
          data: {
            id: 'pdf-file-id'
          }
        };
      }
    }
  };

  const result = await uploadPdfToDrive({
    drive,
    folderId: 'results-folder',
    fileName: 'summary.pdf',
    pdfBuffer: Buffer.from('%PDF-test')
  });

  assert.equal(result.webViewLink, 'https://drive.google.com/file/d/pdf-file-id/view');
});
