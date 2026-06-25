const { assertConfigHeaders } = require('../context/loader');
const { createOpenAIClient } = require('../ai/client');
const { generateAiReview } = require('../ai/review');
const { deliverDiscordCard, selectDiscordWebhook } = require('../delivery/discord');
const { generateSummaryPdfBuffer } = require('../pdf/summary');
const { uploadPdfToR2 } = require('../storage/r2');
const { createDriveDownloader } = require('../audio/download');
const { chunkAudio, normalizeAudio } = require('../audio/ffmpeg');
const { transcribeAudioChunks } = require('../audio/transcribe');
const { createDriveReader, listFilesRecursively } = require('../google/drive');
const { createDriveClient, createGoogleAuth, createSheetsClient } = require('../google/auth');
const { readSheetRows } = require('../google/sheets');
const { logError, logInfo } = require('../utils/logger');
const { normalizeNewRows, processPendingRows } = require('./processor');

async function runOnce(config) {
  const auth = await createGoogleAuth(config);
  const sheets = createSheetsClient(auth);
  const drive = createDriveClient(auth);
  const openaiClient = createOpenAIClient(config);
  const sheet = await readSheetRows(sheets, config.spreadsheetId, config.responseSheetName);

  await normalizeNewRows({
    sheets,
    spreadsheetId: config.spreadsheetId,
    sheetName: config.responseSheetName,
    headers: sheet.headers,
    rows: sheet.rows
  });

  const refreshedSheet = await readSheetRows(sheets, config.spreadsheetId, config.responseSheetName);
  const configSheet = await readSheetRows(sheets, config.spreadsheetId, config.configSheetName);
  assertConfigHeaders(configSheet.headers);
  const driveFiles = await listFilesRecursively(drive, config.driveRootFolderId);

  await processPendingRows({
    sheets,
    spreadsheetId: config.spreadsheetId,
    sheetName: config.responseSheetName,
    headers: refreshedSheet.headers,
    rows: refreshedSheet.rows,
    configRows: configSheet.rows.map((row) => row.data),
    driveFiles,
    driveReader: createDriveReader(drive),
    materialMaxChars: config.materialMaxChars,
    audioProcessor: ({ sessionId, audioCell }) => {
      const { processSessionAudio } = require('../audio/processor');
      return processSessionAudio({
        sessionId,
        audioCell,
        tempDir: config.tempDir,
        audioSampleRate: config.audioSampleRate,
        audioBitrate: config.audioBitrate,
        audioChunkSeconds: config.audioChunkSeconds,
        useLocalChunking: config.audioLocalChunking,
        keepTempOnFailure: config.audioKeepTempOnFailure,
        transcriptCacheEnabled: config.transcriptCacheEnabled,
        transcriptCacheDir: config.transcriptCacheDir || undefined,
        driveDownloader: createDriveDownloader(drive),
        audioTools: {
          normalizeAudio,
          chunkAudio
        },
        transcriber: {
          transcribeAudioChunks: ({ files }) => transcribeAudioChunks({
            files,
            serviceUrl: config.transcribeServiceUrl,
            apiKey: config.transcribeApiKey
          })
        }
      });
    },
    aiReviewProcessor: ({ row, contextResult, transcriptResult }) => {
      return generateAiReview({
        openaiClient,
        model: config.openaiModel,
        row,
        contextResult,
        transcriptResult,
        debugAiResponse: config.debugAiResponse,
        debugDir: `${config.tempDir}/ai-debug`
      });
    },
    deliveryProcessor: async ({ row, aiReview }) => {
      const sessionType = String(row.Jenis || '').trim().toLowerCase();
      const pdfBuffer = generateSummaryPdfBuffer({
        title: `${sessionType === 'meeting' ? 'Meeting' : 'Training'} Review - ${row['Session ID']}`,
        metadata: {
          session_id: row['Session ID'],
          session_type: sessionType,
          module_name: row['Modul Training'],
          trainer_name: row['Nama Trainer'],
          location: row['Lokasi Training'],
          date: row.Tanggal,
          participant_count: row['Jumlah Peserta']
        },
        summaryOutput: aiReview.summary_output
      });
      const pdfObjectKey = `${config.cloudflareR2Prefix}/${row['Session ID']}-summary.pdf`;
      const uploadResult = await uploadPdfToR2({
        accountId: config.cloudflareR2AccountId,
        bucketName: config.cloudflareR2Bucket,
        accessKeyId: config.cloudflareR2AccessKeyId,
        secretAccessKey: config.cloudflareR2SecretAccessKey,
        publicBaseUrl: config.cloudflareR2PublicBaseUrl,
        key: pdfObjectKey,
        pdfBuffer
      });
      const webhookUrl = selectDiscordWebhook(sessionType, {
        trainingWebhookUrl: config.discordTrainingWebhookUrl,
        meetingWebhookUrl: config.discordMeetingWebhookUrl
      });
      const discordResult = await deliverDiscordCard({
        webhookUrl,
        row,
        aiReview,
        pdfUrl: uploadResult.publicUrl
      });
      return {
        webhook_type: sessionType,
        discord_message_id: discordResult.discord_message_id,
        pdf_object_key: uploadResult.objectKey,
        pdf_url: uploadResult.publicUrl,
        payload_count: discordResult.payload_count
      };
    }
  });
}

async function runPollingLoop(config) {
  logInfo('Worker started', {
    responseSheetName: config.responseSheetName,
    pollIntervalSeconds: config.pollIntervalSeconds
  });

  while (true) {
    try {
      await runOnce(config);
    } catch (error) {
      logError('Worker iteration failed', { error: error.message });
    }

    await sleep(config.pollIntervalSeconds * 1000);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = {
  runOnce,
  runPollingLoop,
  sleep
};
