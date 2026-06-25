const { google } = require('googleapis');

const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive'
];

async function createGoogleAuth(config) {
  const auth = new google.auth.GoogleAuth({
    keyFile: config.googleApplicationCredentials,
    scopes: SCOPES
  });

  return auth;
}

function createSheetsClient(auth) {
  return google.sheets({ version: 'v4', auth });
}

function createDriveClient(auth) {
  return google.drive({ version: 'v3', auth });
}

module.exports = {
  SCOPES,
  createDriveClient,
  createGoogleAuth,
  createSheetsClient
};
