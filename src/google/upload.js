const { Readable } = require('stream');

async function uploadPdfToDrive({ drive, folderId, fileName, pdfBuffer }) {
  const response = await drive.files.create({
    requestBody: {
      name: fileName,
      parents: [folderId],
      mimeType: 'application/pdf'
    },
    media: {
      mimeType: 'application/pdf',
      body: Readable.from(pdfBuffer)
    },
    fields: 'id, webViewLink'
  });

  return {
    fileId: response.data.id,
    webViewLink: response.data.webViewLink || `https://drive.google.com/file/d/${response.data.id}/view`
  };
}

module.exports = {
  uploadPdfToDrive
};
