const crypto = require('crypto');
const { extractDriveFileIds } = require('../utils/driveIds');
const { isBlank } = require('../utils/text');

const HEADERS = [
  'Timestamp',
  'Email Address',
  'Tanggal',
  'Jenis',
  'Modul Training',
  'Nama Trainer',
  'Lokasi Training',
  'Jumlah Peserta',
  'Rekaman Suara Training (WAJIB MP3)',
  'Materi Training',
  'Session ID',
  'Status',
  'Result',
  'Error'
];

const STATUS = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  SENT: 'SENT',
  FAILED: 'FAILED'
};

const ALLOWED_STATUSES = new Set(Object.values(STATUS));

function assertRequiredHeaders(headers) {
  const missing = HEADERS.filter((header) => !headers.includes(header));
  if (missing.length > 0) {
    throw new Error(`Missing required sheet headers: ${missing.join(', ')}`);
  }
}

function normalizeSessionType(value) {
  return String(value || '').trim().toLowerCase();
}

function normalizeStatus(value) {
  return String(value || '').trim().toUpperCase();
}

function generateSessionId(sessionType, now = new Date()) {
  const type = normalizeSessionType(sessionType).toUpperCase();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mi = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const random4 = String(crypto.randomInt(0, 10000)).padStart(4, '0');

  return `${type}-${yyyy}${mm}${dd}-${hh}${mi}${ss}-${random4}`;
}

function validateIntake(row) {
  const errors = [];
  const sessionType = normalizeSessionType(row.Jenis);

  if (!['training', 'meeting'].includes(sessionType)) {
    errors.push('Jenis must be training or meeting');
  }

  for (const field of requiredBaseFields()) {
    if (isBlank(row[field])) {
      errors.push(`${field} is required`);
    }
  }

  if (sessionType === 'training' && isBlank(row['Modul Training'])) {
    errors.push('Modul Training is required for training sessions');
  }

  const audioFileIds = extractDriveFileIds(row['Rekaman Suara Training (WAJIB MP3)']);
  if (audioFileIds.length === 0) {
    errors.push('Rekaman Suara Training (WAJIB MP3) must contain at least one valid Google Drive file ID');
  }

  return {
    valid: errors.length === 0,
    errors,
    sessionType,
    audioFileIds
  };
}

function requiredBaseFields() {
  return [
    'Timestamp',
    'Email Address',
    'Tanggal',
    'Jenis',
    'Nama Trainer',
    'Lokasi Training',
    'Jumlah Peserta',
    'Rekaman Suara Training (WAJIB MP3)'
  ];
}

function shouldProcessRow(row) {
  return normalizeStatus(row.Status) === STATUS.PENDING;
}

function isEmptyStatus(row) {
  return isBlank(row.Status);
}

function assertAllowedExistingStatus(row) {
  const status = normalizeStatus(row.Status);
  if (status && !ALLOWED_STATUSES.has(status)) {
    throw new Error(`Invalid Status "${row.Status}". Allowed values: ${Array.from(ALLOWED_STATUSES).join(', ')}`);
  }
}

module.exports = {
  ALLOWED_STATUSES,
  HEADERS,
  STATUS,
  assertAllowedExistingStatus,
  assertRequiredHeaders,
  generateSessionId,
  isEmptyStatus,
  normalizeSessionType,
  normalizeStatus,
  requiredBaseFields,
  shouldProcessRow,
  validateIntake
};
