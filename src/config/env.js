try {
  require('dotenv').config();
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') {
    throw error;
  }
}

const DEFAULTS = {
  RESPONSE_SHEET_NAME: 'Form Responses 1',
  CONFIG_SHEET_NAME: 'Config',
  OPENAI_MODEL: 'gpt-4.1',
  TEMP_DIR: './tmp',
  POLL_INTERVAL_SECONDS: '60'
};

const REQUIRED_ENV = [
  'GOOGLE_APPLICATION_CREDENTIALS',
  'SPREADSHEET_ID',
  'RESPONSE_SHEET_NAME',
  'CONFIG_SHEET_NAME',
  'DRIVE_ROOT_FOLDER_ID',
  'OPENAI_API_KEY',
  'OPENAI_MODEL',
  'DISCORD_TRAINING_WEBHOOK_URL',
  'DISCORD_MEETING_WEBHOOK_URL',
  'CLOUDFLARE_R2_ACCOUNT_ID',
  'CLOUDFLARE_R2_BUCKET',
  'CLOUDFLARE_R2_ACCESS_KEY_ID',
  'CLOUDFLARE_R2_SECRET_ACCESS_KEY',
  'CLOUDFLARE_R2_PUBLIC_BASE_URL',
  'TEMP_DIR',
  'POLL_INTERVAL_SECONDS',
  'TRANSCRIBE_SERVICE_URL',
  'TRANSCRIBE_API_KEY'
];

function loadEnv(source = process.env) {
  const env = { ...DEFAULTS, ...source };
  const missing = REQUIRED_ENV.filter((key) => !env[key] || String(env[key]).trim() === '');

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  const pollIntervalSeconds = Number.parseInt(env.POLL_INTERVAL_SECONDS, 10);
  if (!Number.isInteger(pollIntervalSeconds) || pollIntervalSeconds <= 0) {
    throw new Error('POLL_INTERVAL_SECONDS must be a positive integer');
  }

  const materialMaxChars = Number.parseInt(env.MATERIAL_MAX_CHARS || '12000', 10);
  if (!Number.isInteger(materialMaxChars) || materialMaxChars <= 0) {
    throw new Error('MATERIAL_MAX_CHARS must be a positive integer');
  }

  return {
    googleApplicationCredentials: env.GOOGLE_APPLICATION_CREDENTIALS,
    spreadsheetId: env.SPREADSHEET_ID,
    responseSheetName: env.RESPONSE_SHEET_NAME,
    configSheetName: env.CONFIG_SHEET_NAME,
    driveRootFolderId: env.DRIVE_ROOT_FOLDER_ID,
    cloudflareR2AccountId: env.CLOUDFLARE_R2_ACCOUNT_ID,
    cloudflareR2Bucket: env.CLOUDFLARE_R2_BUCKET,
    cloudflareR2AccessKeyId: env.CLOUDFLARE_R2_ACCESS_KEY_ID,
    cloudflareR2SecretAccessKey: env.CLOUDFLARE_R2_SECRET_ACCESS_KEY,
    cloudflareR2PublicBaseUrl: env.CLOUDFLARE_R2_PUBLIC_BASE_URL,
    cloudflareR2Prefix: String(env.CLOUDFLARE_R2_PREFIX || 'summaries').replace(/^\/+|\/+$/g, ''),
    openaiApiKey: env.OPENAI_API_KEY,
    openaiModel: env.OPENAI_MODEL,
    discordTrainingWebhookUrl: env.DISCORD_TRAINING_WEBHOOK_URL,
    discordMeetingWebhookUrl: env.DISCORD_MEETING_WEBHOOK_URL,
    tempDir: env.TEMP_DIR,
    pollIntervalSeconds,
    audioChunkSeconds: Number.parseInt(env.AUDIO_CHUNK_SECONDS || '600', 10),
    audioBitrate: env.AUDIO_BITRATE || '32k',
    audioSampleRate: Number.parseInt(env.AUDIO_SAMPLE_RATE || '16000', 10),
    audioLocalChunking: String(env.AUDIO_LOCAL_CHUNKING || 'false').trim().toLowerCase() === 'true',
    audioKeepTempOnFailure: String(env.AUDIO_KEEP_TEMP_ON_FAILURE || 'false').trim().toLowerCase() === 'true',
    transcriptCacheEnabled: String(env.TRANSCRIPT_CACHE_ENABLED || 'false').trim().toLowerCase() === 'true',
    transcriptCacheDir: env.TRANSCRIPT_CACHE_DIR || '',
    materialMaxChars,
    debugAiResponse: String(env.DEBUG_AI_RESPONSE || 'false').trim().toLowerCase() === 'true',
    transcribeServiceUrl: env.TRANSCRIBE_SERVICE_URL,
    transcribeApiKey: env.TRANSCRIBE_API_KEY
  };
}

module.exports = {
  DEFAULTS,
  REQUIRED_ENV,
  loadEnv
};
