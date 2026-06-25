const assert = require('node:assert/strict');
const test = require('node:test');
const {
  HEADERS,
  assertRequiredHeaders,
  generateSessionId,
  normalizeSessionType,
  shouldProcessRow,
  validateIntake
} = require('../src/worker/intake');

function validTrainingRow(overrides = {}) {
  return {
    Timestamp: '2026-06-12 13:42:15',
    'Email Address': 'trainer@example.com',
    Tanggal: '2026-06-12',
    Jenis: 'Training',
    'Modul Training': 'A1-Paradigma',
    'Nama Trainer': 'Trainer Name',
    'Lokasi Training': 'Jakarta',
    'Jumlah Peserta': '10',
    'Rekaman Suara Training (WAJIB MP3)': 'https://drive.google.com/open?id=FILE_ID_1',
    'Materi Training': '',
    'Session ID': '',
    Status: '',
    Result: '',
    Error: '',
    ...overrides
  };
}

test('validates a complete training row', () => {
  const result = validateIntake(validTrainingRow());

  assert.equal(result.valid, true);
  assert.equal(result.sessionType, 'training');
  assert.deepEqual(result.audioFileIds, ['FILE_ID_1']);
});

test('allows meeting without module or material', () => {
  const result = validateIntake(validTrainingRow({
    Jenis: 'meeting',
    'Modul Training': '',
    'Materi Training': ''
  }));

  assert.equal(result.valid, true);
  assert.equal(result.sessionType, 'meeting');
});

test('fails invalid session type and missing audio id clearly', () => {
  const result = validateIntake(validTrainingRow({
    Jenis: 'workshop',
    'Rekaman Suara Training (WAJIB MP3)': 'not-a-drive-link'
  }));

  assert.equal(result.valid, false);
  assert.match(result.errors.join('; '), /Jenis must be training or meeting/);
  assert.match(result.errors.join('; '), /valid Google Drive file ID/);
});

test('requires module for training', () => {
  const result = validateIntake(validTrainingRow({ 'Modul Training': '' }));

  assert.equal(result.valid, false);
  assert.match(result.errors.join('; '), /Modul Training is required/);
});

test('detects missing required headers', () => {
  assert.throws(
    () => assertRequiredHeaders(HEADERS.filter((header) => header !== 'Status')),
    /Missing required sheet headers: Status/
  );
});

test('generates session id in documented format', () => {
  const sessionId = generateSessionId('training', new Date('2026-06-12T13:42:15'));

  assert.match(sessionId, /^TRAINING-20260612-134215-\d{4}$/);
});

test('normalizes session type and pending row selection', () => {
  assert.equal(normalizeSessionType(' Training '), 'training');
  assert.equal(shouldProcessRow({ Status: 'pending' }), true);
  assert.equal(shouldProcessRow({ Status: 'SENT' }), false);
});
