const fs = require('fs/promises');
const path = require('path');
const { sanitizePathSegment } = require('../utils/temp');

async function downloadDriveAudio(drive, fileId, targetDir, fileIndex) {
  const metadata = await drive.files.get({
    fileId,
    fields: 'id, name, mimeType'
  });

  const fileName = metadata.data.name || `audio-${fileIndex}.mp3`;
  const targetPath = path.join(targetDir, `${String(fileIndex).padStart(2, '0')}-${sanitizePathSegment(fileName)}`);
  const response = await drive.files.get(
    {
      fileId,
      alt: 'media'
    },
    {
      responseType: 'arraybuffer'
    }
  );

  await fs.writeFile(targetPath, Buffer.from(response.data));

  return {
    fileId,
    fileName,
    path: targetPath
  };
}

function createDriveDownloader(drive) {
  return {
    downloadFile(fileId, targetPath, fileIndex) {
      return downloadDriveAudio(drive, fileId, targetPath, fileIndex);
    }
  };
}

module.exports = {
  createDriveDownloader,
  downloadDriveAudio
};
