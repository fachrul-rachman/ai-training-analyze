const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';
const GOOGLE_DOC_MIME_TYPE = 'application/vnd.google-apps.document';

async function listFilesRecursively(drive, rootFolderId) {
  const files = [];
  await collectFolderFiles(drive, rootFolderId, files);
  return files;
}

async function collectFolderFiles(drive, folderId, files) {
  let pageToken;

  do {
    const response = await drive.files.list({
      q: `'${folderId}' in parents and trashed = false`,
      fields: 'nextPageToken, files(id, name, mimeType)',
      pageSize: 1000,
      pageToken
    });

    const pageFiles = response.data.files || [];
    for (const file of pageFiles) {
      files.push(file);

      if (file.mimeType === FOLDER_MIME_TYPE) {
        await collectFolderFiles(drive, file.id, files);
      }
    }

    pageToken = response.data.nextPageToken;
  } while (pageToken);
}

async function readDriveFileText(drive, file) {
  if (file.mimeType === GOOGLE_DOC_MIME_TYPE) {
    const response = await drive.files.export(
      {
        fileId: file.id,
        mimeType: 'text/plain'
      },
      {
        responseType: 'arraybuffer'
      }
    );

    return Buffer.from(response.data).toString('utf8');
  }

  const response = await drive.files.get(
    {
      fileId: file.id,
      alt: 'media'
    },
    {
      responseType: 'arraybuffer'
    }
  );

  return Buffer.from(response.data).toString('utf8');
}

function createDriveReader(drive) {
  return {
    async getFileMetadata(fileId) {
      const metadata = await drive.files.get({
        fileId,
        fields: 'id, name, mimeType'
      });

      return metadata.data;
    },
    async readFileBuffer(fileOrId) {
      const file = typeof fileOrId === 'string'
        ? await this.getFileMetadata(fileOrId)
        : fileOrId;
      const response = await drive.files.get(
        {
          fileId: file.id,
          alt: 'media'
        },
        {
          responseType: 'arraybuffer'
        }
      );

      return Buffer.from(response.data);
    },
    async readFileText(fileOrId) {
      if (typeof fileOrId === 'string') {
        const metadata = await this.getFileMetadata(fileOrId);
        return readDriveFileText(drive, metadata);
      }

      return readDriveFileText(drive, fileOrId);
    }
  };
}

module.exports = {
  FOLDER_MIME_TYPE,
  GOOGLE_DOC_MIME_TYPE,
  createDriveReader,
  listFilesRecursively,
  readDriveFileText
};
