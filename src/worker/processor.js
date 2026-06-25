const { updateStatus } = require('../google/sheets');
const { loadSessionContext } = require('../context/loader');
const { processSessionAudio } = require('../audio/processor');
const { summarizeTranscriptResult } = require('../audio/resultSummary');
const { generateAiReview } = require('../ai/review');
const {
  STATUS,
  assertAllowedExistingStatus,
  assertRequiredHeaders,
  generateSessionId,
  isEmptyStatus,
  shouldProcessRow,
  validateIntake
} = require('./intake');
const { logInfo } = require('../utils/logger');

async function normalizeNewRows({ sheets, spreadsheetId, sheetName, headers, rows }) {
  assertRequiredHeaders(headers);

  for (const row of rows) {
    assertAllowedExistingStatus(row.data);

    if (!isEmptyStatus(row.data)) {
      continue;
    }

    const validation = validateIntake(row.data);
    const sessionId = row.data['Session ID'] || (validation.sessionType ? generateSessionId(validation.sessionType) : '');

    if (validation.valid) {
      await updateStatus(sheets, spreadsheetId, sheetName, headers, row.rowNumber, STATUS.PENDING, {
        'Session ID': sessionId,
        Result: '',
        Error: ''
      });
      logInfo('Row moved to PENDING', { rowNumber: row.rowNumber, sessionId });
    } else {
      await updateStatus(sheets, spreadsheetId, sheetName, headers, row.rowNumber, STATUS.FAILED, {
        'Session ID': sessionId,
        Result: '',
        Error: validation.errors.join('; ')
      });
      logInfo('Row moved to FAILED during intake', { rowNumber: row.rowNumber, sessionId });
    }
  }
}

async function processPendingRows({
  sheets,
  spreadsheetId,
  sheetName,
  headers,
  rows,
  configRows,
  driveFiles,
  driveReader,
  materialMaxChars,
  audioProcessor,
  aiReviewProcessor,
  deliveryProcessor
}) {
  for (const row of rows) {
    if (!shouldProcessRow(row.data)) {
      continue;
    }

    if (!configRows || !driveFiles || !driveReader) {
      logInfo('PENDING row detected; context loader not configured for this run', {
        rowNumber: row.rowNumber,
        sessionId: row.data['Session ID']
      });
      continue;
    }

    try {
      const contextResult = await loadSessionContext({
        row: row.data,
        configRows,
        driveFiles,
        driveReader,
        materialMaxChars
      });
      const processor = audioProcessor || processSessionAudio;
      const transcriptResult = await processor({
        sessionId: row.data['Session ID'],
        audioCell: row.data['Rekaman Suara Training (WAJIB MP3)']
      });
      const reviewProcessor = aiReviewProcessor || null;
      const aiReview = reviewProcessor
        ? await reviewProcessor({
          row: row.data,
          contextResult,
          transcriptResult
        })
        : null;
      const deliveryResult = aiReview && deliveryProcessor
        ? await deliveryProcessor({
          row: row.data,
          contextResult,
          transcriptResult,
          aiReview
        })
        : null;

      await updateStatus(sheets, spreadsheetId, sheetName, headers, row.rowNumber, deliveryResult ? STATUS.SENT : STATUS.PROCESSING, {
        Result: JSON.stringify({
          transcript_result: summarizeTranscriptResult(transcriptResult),
          ...(aiReview ? { ai_review: aiReview } : {}),
          ...(deliveryResult ? { discord_delivery: deliveryResult } : {})
        }),
        Error: ''
      });

      logInfo(deliveryResult ? 'Discord delivery completed; row marked SENT' : aiReview ? 'AI review generated; delivery not configured' : 'Audio transcribed; AI review not configured', {
        rowNumber: row.rowNumber,
        sessionId: row.data['Session ID'],
        sessionType: contextResult.sessionType,
        modulOrKey: contextResult.modulOrKey,
        warnings: contextResult.warnings.length,
        fileCount: transcriptResult.file_count,
        chunkCount: transcriptResult.total_chunk_count,
        deliveryPayloads: deliveryResult?.payload_count
      });
    } catch (error) {
      await updateStatus(sheets, spreadsheetId, sheetName, headers, row.rowNumber, STATUS.FAILED, {
        Error: error.message
      });
      logInfo('Row moved to FAILED during processing', {
        rowNumber: row.rowNumber,
        sessionId: row.data['Session ID']
      });
    }
  }
}

module.exports = {
  normalizeNewRows,
  processPendingRows
};
