const fs = require('fs/promises');
const path = require('path');

async function createSessionTempDir(tempDir, sessionId) {
  const sessionDir = path.join(tempDir, sanitizePathSegment(sessionId));
  await fs.mkdir(sessionDir, { recursive: true });
  return sessionDir;
}

async function cleanupTempDir(dirPath) {
  if (!dirPath) {
    return;
  }

  await fs.rm(dirPath, { recursive: true, force: true });
}

function sanitizePathSegment(value) {
  return String(value || 'session').replace(/[^a-z0-9._-]/gi, '_');
}

module.exports = {
  cleanupTempDir,
  createSessionTempDir,
  sanitizePathSegment
};
