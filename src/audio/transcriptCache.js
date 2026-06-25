const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const { sanitizePathSegment } = require('../utils/temp');

function createTranscriptCache({ tempDir, cacheDir } = {}) {
  const dir = cacheDir || path.join(tempDir || './tmp', 'transcript-cache');

  return {
    getPath({ sessionId, audioFileIds }) {
      return buildTranscriptCachePath({ cacheDir: dir, sessionId, audioFileIds });
    },
    async read({ sessionId, audioFileIds }) {
      const filePath = buildTranscriptCachePath({ cacheDir: dir, sessionId, audioFileIds });
      try {
        const cached = JSON.parse(await fs.readFile(filePath, 'utf8'));
        return {
          ...cached,
          transcript_cache: {
            hit: true,
            path: filePath
          }
        };
      } catch (error) {
        if (error.code === 'ENOENT') {
          return null;
        }
        throw error;
      }
    },
    async write({ sessionId, audioFileIds, transcriptResult }) {
      const filePath = buildTranscriptCachePath({ cacheDir: dir, sessionId, audioFileIds });
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, `${JSON.stringify(transcriptResult, null, 2)}\n`, 'utf8');
      return filePath;
    }
  };
}

function buildTranscriptCachePath({ cacheDir, sessionId, audioFileIds }) {
  const safeSessionId = sanitizePathSegment(sessionId || 'session');
  const audioHash = crypto
    .createHash('sha256')
    .update((audioFileIds || []).join('|'))
    .digest('hex')
    .slice(0, 16);
  return path.join(cacheDir, `${safeSessionId}-${audioHash}.json`);
}

module.exports = {
  buildTranscriptCachePath,
  createTranscriptCache
};
