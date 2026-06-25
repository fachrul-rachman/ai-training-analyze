const assert = require('node:assert/strict');
const test = require('node:test');
const { extractDriveFileId, extractDriveFileIds } = require('../src/utils/driveIds');

test('extracts open id Drive URL', () => {
  assert.equal(extractDriveFileId('https://drive.google.com/open?id=FILE_ID_1'), 'FILE_ID_1');
});

test('extracts file d Drive URL', () => {
  assert.equal(extractDriveFileId('https://drive.google.com/file/d/FILE_ID_2/view'), 'FILE_ID_2');
});

test('extracts slash d Drive URL', () => {
  assert.equal(extractDriveFileId('https://drive.google.com/uc?export=download&confirm=1&id=FILE_ID_3'), 'FILE_ID_3');
});

test('extracts multiple ids in order and ignores invalid entries', () => {
  const result = extractDriveFileIds([
    'https://drive.google.com/open?id=FILE_ID_1',
    'not-a-link',
    'https://drive.google.com/file/d/FILE_ID_2/view'
  ].join(', '));

  assert.deepEqual(result, ['FILE_ID_1', 'FILE_ID_2']);
});
