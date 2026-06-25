const fs = require('fs/promises');
const path = require('path');
const { sanitizePathSegment } = require('../utils/temp');

async function writeInvalidAiResponse({ debugDir, sessionId, attempt, content, errorMessage }) {
  const targetDir = debugDir || path.join('./tmp', 'ai-debug');
  await fs.mkdir(targetDir, { recursive: true });

  const safeSessionId = sanitizePathSegment(sessionId || 'unknown-session');
  const filePath = path.join(targetDir, `${safeSessionId}-attempt-${attempt}-${Date.now()}.json`);
  const payload = {
    session_id: sessionId || '',
    attempt,
    error_message: errorMessage,
    raw_content: content || ''
  };

  await fs.writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return filePath;
}

module.exports = {
  writeInvalidAiResponse
};
