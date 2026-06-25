const assert = require('node:assert/strict');
const test = require('node:test');
const {
  buildTranscriptResult,
  extractTranscriptText,
  getAudioMimeType,
  transcribeAudioChunks
} = require('../src/audio/transcribe');

test('extracts transcript text from service merged_transcript', () => {
  assert.equal(extractTranscriptText({
    success: true,
    merged_transcript: 'merged text',
    files: [{ transcript: 'file text' }]
  }), 'merged text');
});

test('extracts transcript text from first file transcript fallback', () => {
  assert.equal(extractTranscriptText({
    success: true,
    files: [{ transcript: 'file text' }]
  }), 'file text');
});

test('fails when transcribe service response is unsuccessful', () => {
  assert.throws(
    () => extractTranscriptText({ success: false, error: 'bad audio' }),
    /Transcription service failed: bad audio/
  );
});

test('builds transcript result preserving file and chunk order', () => {
  const result = buildTranscriptResult([
    {
      fileIndex: 1,
      fileName: 'audio-1.mp3',
      chunks: [
        { chunkIndex: 1, transcript: 'hello' },
        { chunkIndex: 2, transcript: 'world' }
      ]
    },
    {
      fileIndex: 2,
      fileName: 'audio-2.mp3',
      chunks: [
        { chunkIndex: 1, transcript: 'again' }
      ]
    }
  ]);

  assert.equal(result.success, true);
  assert.equal(result.file_count, 2);
  assert.equal(result.total_chunk_count, 3);
  assert.match(result.merged_transcript, /\[FILE 1: audio-1\.mp3\]\nhello\n\nworld/);
  assert.equal(result.files[0].chunk_count, 2);
});

test('transcribes audio chunks with multipart file field and x-api-key', async () => {
  const calls = [];
  const result = await transcribeAudioChunks({
    files: [{
      fileIndex: 1,
      fileName: 'audio.mp3',
      chunks: [
        { chunkIndex: 1, path: __filename },
        { chunkIndex: 2, path: __filename }
      ]
    }],
    serviceUrl: 'https://example.com/transcribe',
    apiKey: 'secret-key',
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return {
        ok: true,
        async json() {
          return {
            success: true,
            merged_transcript: `transcript ${calls.length}`
          };
        }
      };
    }
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://example.com/transcribe');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.headers['x-api-key'], 'secret-key');
  assert.equal(calls[0].options.body.has('file'), true);
  assert.equal(result.total_chunk_count, 2);
  assert.match(result.merged_transcript, /transcript 1/);
  assert.match(result.merged_transcript, /transcript 2/);
});

test('sets audio MIME type from file extension', () => {
  assert.equal(getAudioMimeType('chunk.mp3'), 'audio/mpeg');
  assert.equal(getAudioMimeType('chunk.wav'), 'audio/wav');
  assert.equal(getAudioMimeType('chunk.m4a'), 'audio/mp4');
  assert.equal(getAudioMimeType('chunk.bin'), 'application/octet-stream');
});
