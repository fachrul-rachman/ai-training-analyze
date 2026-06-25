const assert = require('node:assert/strict');
const fs = require('fs/promises');
const os = require('os');
const test = require('node:test');
const path = require('path');
const { processSessionAudio } = require('../src/audio/processor');

test('processes multiple audio Drive files in order and sends normalized files by default', async () => {
  const calls = [];
  let cleaned = false;

  const result = await processSessionAudio({
    sessionId: 'TRAINING-20260612-160226-7362',
    audioCell: [
      'https://drive.google.com/open?id=file-1',
      'https://drive.google.com/file/d/file-2/view'
    ].join(', '),
    tempDir: './tmp',
    audioSampleRate: 16000,
    audioBitrate: '32k',
    audioChunkSeconds: 600,
    driveDownloader: {
      async downloadFile(fileId, targetPath) {
        calls.push(['download', fileId, targetPath]);
        return {
          fileId,
          fileName: `${fileId}.mp3`,
          path: targetPath
        };
      }
    },
    audioTools: {
      async createSessionTempDir() {
        return 'tmp/session';
      },
      async normalizeAudio(inputPath, outputPath) {
        calls.push(['normalize', inputPath, outputPath]);
        return outputPath;
      },
      async chunkAudio(inputPath, outputDir) {
        calls.push(['chunk', inputPath, outputDir]);
        return [
          { chunkIndex: 1, path: `${outputDir}/chunk-001.mp3` }
        ];
      },
      async cleanupTempDir() {
        cleaned = true;
      }
    },
    transcriber: {
      async transcribeAudioChunks({ files }) {
        return {
          success: true,
          file_count: files.length,
          total_chunk_count: files.reduce((sum, file) => sum + file.chunks.length, 0),
          merged_transcript: files.map((file) => `[FILE ${file.fileIndex}: ${file.fileName}]\ntext ${file.fileIndex}`).join('\n\n'),
          files: files.map((file) => ({
            file_index: file.fileIndex,
            file_name: file.fileName,
            success: true,
            chunk_count: file.chunks.length,
            transcript: `text ${file.fileIndex}`
          }))
        };
      }
    }
  });

  assert.equal(result.file_count, 2);
  assert.deepEqual(calls.filter((call) => call[0] === 'download').map((call) => call[1]), ['file-1', 'file-2']);
  assert.equal(calls.filter((call) => call[0] === 'chunk').length, 0);
  assert.equal(cleaned, true);
});

test('can locally chunk audio when local chunking is enabled', async () => {
  const calls = [];

  await processSessionAudio({
    sessionId: 'SESSION',
    audioCell: 'https://drive.google.com/open?id=file-1',
    tempDir: './tmp',
    audioSampleRate: 16000,
    audioBitrate: '32k',
    audioChunkSeconds: 600,
    useLocalChunking: true,
    driveDownloader: {
      async downloadFile(fileId, targetPath) {
        return {
          fileId,
          fileName: 'audio.mp3',
          path: `${targetPath}/audio.mp3`
        };
      }
    },
    audioTools: {
      async createSessionTempDir() {
        return 'tmp/session';
      },
      async normalizeAudio(inputPath, outputPath) {
        return outputPath;
      },
      async chunkAudio(inputPath, outputDir) {
        calls.push(['chunk', inputPath, outputDir]);
        return [{ chunkIndex: 1, path: path.join(outputDir, 'chunk-001.mp3') }];
      },
      async cleanupTempDir() {}
    },
    transcriber: {
      async transcribeAudioChunks({ files }) {
        assert.equal(files[0].chunks[0].path, path.join('tmp/session', 'file-1', 'chunks', 'chunk-001.mp3'));
        return {
          success: true,
          file_count: 1,
          total_chunk_count: 1,
          merged_transcript: 'text',
          files: []
        };
      }
    }
  });

  assert.equal(calls.length, 1);
});

test('reuses cached transcript result when transcript cache is enabled', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'audio-cache-test-'));
  let transcribeCalls = 0;
  let downloadCalls = 0;

  const baseOptions = {
    sessionId: 'TRAINING-20260612-160226-7362',
    audioCell: 'https://drive.google.com/open?id=file-1',
    tempDir,
    audioSampleRate: 16000,
    audioBitrate: '32k',
    audioChunkSeconds: 600,
    transcriptCacheEnabled: true,
    driveDownloader: {
      async downloadFile(fileId, targetPath) {
        downloadCalls += 1;
        return {
          fileId,
          fileName: 'audio.mp3',
          path: `${targetPath}/audio.mp3`
        };
      }
    },
    audioTools: {
      async normalizeAudio(inputPath, outputPath) {
        return outputPath;
      },
      async chunkAudio(inputPath, outputDir) {
        return [{ chunkIndex: 1, path: path.join(outputDir, 'chunk-001.mp3') }];
      }
    },
    transcriber: {
      async transcribeAudioChunks() {
        transcribeCalls += 1;
        return {
          success: true,
          file_count: 1,
          total_chunk_count: 1,
          merged_transcript: 'cached transcript text',
          files: [{
            file_index: 1,
            file_name: 'audio.mp3',
            success: true,
            chunk_count: 1,
            transcript: 'cached transcript text'
          }]
        };
      }
    }
  };

  const first = await processSessionAudio(baseOptions);
  const second = await processSessionAudio({
    ...baseOptions,
    driveDownloader: {
      async downloadFile() {
        throw new Error('download should not run on cache hit');
      }
    }
  });

  assert.equal(first.merged_transcript, 'cached transcript text');
  assert.equal(second.merged_transcript, 'cached transcript text');
  assert.equal(second.transcript_cache.hit, true);
  assert.equal(transcribeCalls, 1);
  assert.equal(downloadCalls, 1);
});

test('fails when audio cell has no Drive file IDs', async () => {
  await assert.rejects(
    () => processSessionAudio({
      sessionId: 'SESSION',
      audioCell: 'not a drive link',
      tempDir: './tmp',
      audioSampleRate: 16000,
      audioBitrate: '32k',
      audioChunkSeconds: 600,
      driveDownloader: {},
      audioTools: {},
      transcriber: {}
    }),
    /Audio field must contain at least one valid Google Drive file ID/
  );
});

test('keeps temp folder on failure when debug flag is enabled', async () => {
  let cleaned = false;

  await assert.rejects(
    () => processSessionAudio({
      sessionId: 'SESSION',
      audioCell: 'https://drive.google.com/open?id=file-1',
      tempDir: './tmp',
      audioSampleRate: 16000,
      audioBitrate: '32k',
      audioChunkSeconds: 600,
      keepTempOnFailure: true,
      driveDownloader: {
        async downloadFile() {
          return {
            fileName: 'audio.mp3',
            path: 'tmp/session/source/audio.mp3'
          };
        }
      },
      audioTools: {
        async createSessionTempDir() {
          return 'tmp/session';
        },
        async normalizeAudio() {
          return 'tmp/session/normalized/audio.mp3';
        },
        async chunkAudio() {
          return [{ chunkIndex: 1, path: 'tmp/session/chunks/chunk-000.mp3' }];
        },
        async cleanupTempDir() {
          cleaned = true;
        }
      },
      transcriber: {
        async transcribeAudioChunks() {
          throw new Error('transcribe failed');
        }
      }
    }),
    /transcribe failed \| temp kept at tmp\/session/
  );

  assert.equal(cleaned, false);
});
