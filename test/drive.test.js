const assert = require('node:assert/strict');
const test = require('node:test');
const {
  FOLDER_MIME_TYPE,
  GOOGLE_DOC_MIME_TYPE,
  createDriveReader,
  listFilesRecursively,
  readDriveFileText
} = require('../src/google/drive');

test('lists Drive files recursively', async () => {
  const drive = {
    files: {
      async list({ q }) {
        if (q.includes("'root'")) {
          return {
            data: {
              files: [
                { id: 'folder-1', name: 'Rubrics', mimeType: FOLDER_MIME_TYPE },
                { id: 'file-1', name: 'prompts.md', mimeType: 'text/markdown' }
              ]
            }
          };
        }

        return {
          data: {
            files: [
              { id: 'file-2', name: 'Rubric_Training.md', mimeType: 'text/markdown' }
            ]
          }
        };
      }
    }
  };

  const result = await listFilesRecursively(drive, 'root');

  assert.deepEqual(result.map((file) => file.id), ['folder-1', 'file-2', 'file-1']);
});

test('reads Google Docs files through export', async () => {
  const drive = {
    files: {
      async export() {
        return { data: Buffer.from('google doc text') };
      }
    }
  };

  const result = await readDriveFileText(drive, {
    id: 'doc-1',
    name: 'doc',
    mimeType: GOOGLE_DOC_MIME_TYPE
  });

  assert.equal(result, 'google doc text');
});

test('reads regular Drive files through media download', async () => {
  const drive = {
    files: {
      async get() {
        return { data: Buffer.from('markdown text') };
      }
    }
  };

  const result = await readDriveFileText(drive, {
    id: 'file-1',
    name: 'file',
    mimeType: 'text/markdown'
  });

  assert.equal(result, 'markdown text');
});

test('drive reader fetches metadata when given a file ID', async () => {
  const calls = [];
  const drive = {
    files: {
      async get(params) {
        calls.push(params);
        if (params.fields) {
          return {
            data: {
              id: params.fileId,
              name: 'file',
              mimeType: 'text/markdown'
            }
          };
        }

        return { data: Buffer.from('file text') };
      }
    }
  };

  const result = await createDriveReader(drive).readFileText('file-1');

  assert.equal(result, 'file text');
  assert.equal(calls[0].fields, 'id, name, mimeType');
});
