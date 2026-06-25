const assert = require('node:assert/strict');
const test = require('node:test');
const { loadEnv } = require('../src/config/env');

const completeEnv = {
  GOOGLE_APPLICATION_CREDENTIALS: './service-account.json',
  SPREADSHEET_ID: 'sheet-id',
  DRIVE_ROOT_FOLDER_ID: 'drive-root',
  OPENAI_API_KEY: 'openai-key',
  DISCORD_TRAINING_WEBHOOK_URL: 'https://discord.com/api/webhooks/training',
  DISCORD_MEETING_WEBHOOK_URL: 'https://discord.com/api/webhooks/meeting',
  CLOUDFLARE_R2_ACCOUNT_ID: 'account-id',
  CLOUDFLARE_R2_BUCKET: 'review-bucket',
  CLOUDFLARE_R2_ACCESS_KEY_ID: 'access-key',
  CLOUDFLARE_R2_SECRET_ACCESS_KEY: 'secret-key',
  CLOUDFLARE_R2_PUBLIC_BASE_URL: 'https://cdn.example.com/reviews',
  TRANSCRIBE_SERVICE_URL: 'https://example.com/transcribe',
  TRANSCRIBE_API_KEY: 'transcribe-key'
};

test('loads defaults for optional documented environment values', () => {
  const config = loadEnv(completeEnv);

  assert.equal(config.responseSheetName, 'Form Responses 1');
  assert.equal(config.configSheetName, 'Config');
  assert.equal(config.openaiModel, 'gpt-4.1');
  assert.equal(config.tempDir, './tmp');
  assert.equal(config.pollIntervalSeconds, 60);
  assert.equal(config.debugAiResponse, false);
  assert.equal(config.transcriptCacheEnabled, false);
  assert.equal(config.transcriptCacheDir, '');
  assert.equal(config.materialMaxChars, 12000);
  assert.equal(config.cloudflareR2Bucket, 'review-bucket');
  assert.equal(config.cloudflareR2Prefix, 'summaries');
});

test('enables AI response debug mode explicitly', () => {
  const config = loadEnv({ ...completeEnv, DEBUG_AI_RESPONSE: 'true' });

  assert.equal(config.debugAiResponse, true);
});

test('enables transcript cache mode explicitly', () => {
  const config = loadEnv({
    ...completeEnv,
    TRANSCRIPT_CACHE_ENABLED: 'true',
    TRANSCRIPT_CACHE_DIR: './tmp/test-transcripts'
  });

  assert.equal(config.transcriptCacheEnabled, true);
  assert.equal(config.transcriptCacheDir, './tmp/test-transcripts');
});

test('fails clearly when required env is missing', () => {
  assert.throws(
    () => loadEnv({ ...completeEnv, SPREADSHEET_ID: '' }),
    /Missing required environment variables: SPREADSHEET_ID/
  );
});

test('fails clearly when poll interval is invalid', () => {
  assert.throws(
    () => loadEnv({ ...completeEnv, POLL_INTERVAL_SECONDS: '0' }),
    /POLL_INTERVAL_SECONDS must be a positive integer/
  );
});

test('fails clearly when material character limit is invalid', () => {
  assert.throws(
    () => loadEnv({ ...completeEnv, MATERIAL_MAX_CHARS: '0' }),
    /MATERIAL_MAX_CHARS must be a positive integer/
  );
});
