const fs = require('fs/promises');
const path = require('path');
const { extractDriveFileIds } = require('../utils/driveIds');
const { cleanupTempDir, createSessionTempDir } = require('../utils/temp');
const { chunkAudio, normalizeAudio } = require('./ffmpeg');
const { transcribeAudioChunks } = require('./transcribe');
const { createTranscriptCache } = require('./transcriptCache');

async function processSessionAudio({
  sessionId,
  audioCell,
  tempDir,
  audioSampleRate,
  audioBitrate,
  audioChunkSeconds,
  useLocalChunking = false,
  keepTempOnFailure = false,
  transcriptCacheEnabled = false,
  transcriptCacheDir,
  driveDownloader,
  audioTools = {},
  transcriber = {}
}) {
  const audioFileIds = extractDriveFileIds(audioCell);
  if (audioFileIds.length === 0) {
    throw new Error('Audio field must contain at least one valid Google Drive file ID');
  }

  const tools = {
    createSessionTempDir,
    normalizeAudio,
    chunkAudio,
    cleanupTempDir,
    ...audioTools
  };
  const chunkTranscriber = transcriber.transcribeAudioChunks || transcribeAudioChunks;
  const transcriptCache = createTranscriptCache({
    tempDir,
    cacheDir: transcriptCacheDir
  });
  let sessionTempDir;

  try {
    if (transcriptCacheEnabled) {
      const cached = await transcriptCache.read({ sessionId, audioFileIds });
      if (cached) {
        return cached;
      }
    }

    sessionTempDir = await tools.createSessionTempDir(tempDir, sessionId);
    const files = [];

    for (const [index, fileId] of audioFileIds.entries()) {
      const fileIndex = index + 1;
      const downloadDir = path.join(sessionTempDir, `file-${fileIndex}`, 'source');
      const normalizedDir = path.join(sessionTempDir, `file-${fileIndex}`, 'normalized');
      const chunksDir = path.join(sessionTempDir, `file-${fileIndex}`, 'chunks');
      await fs.mkdir(downloadDir, { recursive: true });
      await fs.mkdir(normalizedDir, { recursive: true });
      await fs.mkdir(chunksDir, { recursive: true });

      const downloaded = await driveDownloader.downloadFile(fileId, downloadDir, fileIndex);
      const normalizedPath = path.join(normalizedDir, `${String(fileIndex).padStart(2, '0')}-normalized.mp3`);
      await tools.normalizeAudio(downloaded.path, normalizedPath, {
        sampleRate: audioSampleRate,
        bitrate: audioBitrate
      });
      const chunks = useLocalChunking
        ? await tools.chunkAudio(normalizedPath, chunksDir, {
          chunkSeconds: audioChunkSeconds,
          sampleRate: audioSampleRate,
          bitrate: audioBitrate
        })
        : [{ chunkIndex: 1, path: normalizedPath }];

      if (chunks.length === 0) {
        throw new Error(`Audio file produced no chunks: ${downloaded.fileName}`);
      }

      files.push({
        fileIndex,
        fileName: downloaded.fileName,
        chunks
      });
    }

    const transcriptResult = await chunkTranscriber({
      files
    });

    if (transcriptCacheEnabled && transcriptResult?.success === true) {
      const cachePath = await transcriptCache.write({ sessionId, audioFileIds, transcriptResult });
      transcriptResult.transcript_cache = {
        hit: false,
        path: cachePath
      };
    }

    return transcriptResult;
  } catch (error) {
    if (keepTempOnFailure && sessionTempDir) {
      error.message = `${error.message} | temp kept at ${sessionTempDir}`;
    }
    throw error;
  } finally {
    if (!keepTempOnFailure) {
      await tools.cleanupTempDir(sessionTempDir);
    }
  }
}

module.exports = {
  processSessionAudio
};
