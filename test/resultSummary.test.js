const assert = require('node:assert/strict');
const test = require('node:test');
const { summarizeTranscriptResult } = require('../src/audio/resultSummary');

test('summarizes transcript result without transcript text', () => {
  const result = summarizeTranscriptResult({
    success: true,
    file_count: 1,
    total_chunk_count: 2,
    merged_transcript: 'long transcript',
    files: [{
      file_index: 1,
      file_name: 'audio.mp3',
      success: true,
      chunk_count: 2,
      transcript: 'file transcript'
    }]
  });

  assert.equal(result.transcript_storage, 'not_stored_in_sheet');
  assert.equal(result.files[0].file_name, 'audio.mp3');
  assert.equal(result.files[0].transcript, undefined);
});

test('summarizes missing transcript files as empty metadata', () => {
  const result = summarizeTranscriptResult({});

  assert.equal(result.success, false);
  assert.equal(result.file_count, 0);
  assert.deepEqual(result.files, []);
});
