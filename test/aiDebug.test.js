const assert = require('node:assert/strict');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const test = require('node:test');
const { writeInvalidAiResponse } = require('../src/ai/debug');

test('writes invalid AI response debug file with sanitized session id', async () => {
  const debugDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ai-review-debug-'));

  const filePath = await writeInvalidAiResponse({
    debugDir,
    sessionId: 'TRAINING/1',
    attempt: 2,
    content: '{"bad":true}',
    errorMessage: 'validation failed'
  });

  const fileName = path.basename(filePath);
  const parsed = JSON.parse(await fs.readFile(filePath, 'utf8'));

  assert.match(fileName, /^TRAINING_1-attempt-2-\d+\.json$/);
  assert.equal(parsed.session_id, 'TRAINING/1');
  assert.equal(parsed.attempt, 2);
  assert.equal(parsed.raw_content, '{"bad":true}');
  assert.equal(parsed.error_message, 'validation failed');
});
