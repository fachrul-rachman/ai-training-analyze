const assert = require('node:assert/strict');
const test = require('node:test');
const { HEADERS } = require('../src/worker/intake');
const { normalizeNewRows, processPendingRows } = require('../src/worker/processor');

function createMockSheets() {
  const calls = [];

  return {
    calls,
    spreadsheets: {
      values: {
        batchUpdate: async (payload) => {
          calls.push(payload);
        }
      }
    }
  };
}

function row(rowNumber, data) {
  return {
    rowNumber,
    data
  };
}

function validRow(overrides = {}) {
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

test('normalizes empty-status valid rows to PENDING', async () => {
  const sheets = createMockSheets();

  await normalizeNewRows({
    sheets,
    spreadsheetId: 'spreadsheet-id',
    sheetName: 'Form Responses 1',
    headers: HEADERS,
    rows: [row(2, validRow())]
  });

  const update = sheets.calls[0].requestBody.data;
  assert.equal(update.find((item) => item.range.endsWith('!L2')).values[0][0], 'PENDING');
  assert.match(update.find((item) => item.range.endsWith('!K2')).values[0][0], /^TRAINING-\d{8}-\d{6}-\d{4}$/);
});

test('normalizes empty-status invalid rows to FAILED with clear error', async () => {
  const sheets = createMockSheets();

  await normalizeNewRows({
    sheets,
    spreadsheetId: 'spreadsheet-id',
    sheetName: 'Form Responses 1',
    headers: HEADERS,
    rows: [row(2, validRow({ Jenis: 'invalid', 'Rekaman Suara Training (WAJIB MP3)': '' }))]
  });

  const update = sheets.calls[0].requestBody.data;
  assert.equal(update.find((item) => item.range.endsWith('!L2')).values[0][0], 'FAILED');
  assert.match(update.find((item) => item.range.endsWith('!N2')).values[0][0], /Jenis must be training or meeting/);
});

test('does not move PENDING rows to PROCESSING in Module 1', async () => {
  const sheets = createMockSheets();

  await processPendingRows({
    sheets,
    spreadsheetId: 'spreadsheet-id',
    sheetName: 'Form Responses 1',
    headers: HEADERS,
    rows: [row(2, validRow({ Status: 'PENDING', 'Session ID': 'TRAINING-20260612-134215-5548' }))]
  });

  assert.equal(sheets.calls.length, 0);
});

test('loads context, transcribes audio, generates AI review, uploads PDF, delivers Discord card, then marks SENT', async () => {
  const sheets = createMockSheets();

  await processPendingRows({
    sheets,
    spreadsheetId: 'spreadsheet-id',
    sheetName: 'Form Responses 1',
    headers: HEADERS,
    rows: [row(2, validRow({ Status: 'PENDING', 'Session ID': 'TRAINING-20260612-134215-5548' }))],
    configRows: [{
      Type: 'training',
      Key: 'A1-Paradigma',
      'Manual Book': 'A1-Paradigma.md',
      Rubric: 'Rubric_Training.md',
      Prompt: 'prompts.md',
      'Basic Output': 'training_basic_discord.md',
      'Summary Output': 'training_summary_discord.md'
    }],
    driveFiles: [
      { id: 'rubric', name: 'Rubric_Training.md', mimeType: 'text/markdown' },
      { id: 'prompt', name: 'prompts.md', mimeType: 'text/markdown' },
      { id: 'basic', name: 'training_basic_discord.md', mimeType: 'text/markdown' },
      { id: 'summary', name: 'training_summary_discord.md', mimeType: 'text/markdown' },
      { id: 'business', name: 'Business Knowledge.md', mimeType: 'text/markdown' },
      { id: 'manual', name: 'A1-Paradigma.md', mimeType: 'text/markdown' }
    ],
    driveReader: {
      async readFileText(file) {
        return `content:${file.id || file}`;
      }
    },
    audioProcessor: async () => ({
      success: true,
      file_count: 1,
      total_chunk_count: 1,
      merged_transcript: `[FILE 1: audio.mp3]\n${'hello '.repeat(10000)}`,
      files: [{
        file_index: 1,
        file_name: 'audio.mp3',
        success: true,
        chunk_count: 1,
        transcript: 'hello '.repeat(10000)
      }]
    }),
    aiReviewProcessor: async ({ transcriptResult }) => ({
      session_type: 'training',
      basic_output: {
        quality_indicator: 'OK',
        confidence: 'Medium',
        quick_summary: `basic ${transcriptResult.file_count}`,
        good_points: ['strength'],
        improvement_points: ['improve'],
        red_flags: [],
        next_actions: ['action']
      },
      summary_output: {
        executive_summary: 'summary'
      }
    }),
    deliveryProcessor: async ({ aiReview }) => ({
      webhook_type: 'training',
      discord_message_id: 'message-id',
      pdf_file_id: 'pdf-id',
      pdf_url: 'https://drive.google.com/file/d/pdf-id/view',
      payload_count: aiReview.basic_output.quick_summary.length > 0 ? 1 : 0
    })
  });

  const update = sheets.calls[0].requestBody.data;
  assert.equal(update.find((item) => item.range.endsWith('!L2')).values[0][0], 'SENT');
  const resultCell = update.find((item) => item.range.endsWith('!M2')).values[0][0];
  assert.equal(resultCell.length < 50000, true);
  assert.doesNotMatch(resultCell, /hello hello hello/);
  const result = JSON.parse(resultCell);
  assert.equal(result.transcript_result.file_count, 1);
  assert.equal(result.transcript_result.files[0].file_name, 'audio.mp3');
  assert.equal(result.transcript_result.files[0].transcript, undefined);
  assert.equal(result.ai_review.basic_output.quality_indicator, 'OK');
  assert.equal(result.ai_review.basic_output.quick_summary, 'basic 1');
  assert.deepEqual(result.discord_delivery, {
    webhook_type: 'training',
    discord_message_id: 'message-id',
    pdf_file_id: 'pdf-id',
    pdf_url: 'https://drive.google.com/file/d/pdf-id/view',
    payload_count: 1
  });
});

test('marks PENDING row FAILED when context loading fails', async () => {
  const sheets = createMockSheets();

  await processPendingRows({
    sheets,
    spreadsheetId: 'spreadsheet-id',
    sheetName: 'Form Responses 1',
    headers: HEADERS,
    rows: [row(2, validRow({ Status: 'PENDING', 'Session ID': 'TRAINING-20260612-134215-5548' }))],
    configRows: [],
    driveFiles: [],
    driveReader: {
      async readFileText() {
        return '';
      }
    }
  });

  const update = sheets.calls[0].requestBody.data;
  assert.equal(update.find((item) => item.range.endsWith('!L2')).values[0][0], 'FAILED');
  assert.match(update.find((item) => item.range.endsWith('!N2')).values[0][0], /Config mapping not found/);
});
