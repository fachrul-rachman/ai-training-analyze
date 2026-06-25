function extractDriveFileIds(value) {
  if (!value) {
    return [];
  }

  return String(value)
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map(extractDriveFileId)
    .filter(Boolean);
}

function extractDriveFileId(value) {
  const text = String(value).trim();
  const patterns = [
    /[?&]id=([^&#]+)/,
    /\/file\/d\/([^/?#]+)/,
    /\/d\/([^/?#]+)/
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      return decodeURIComponent(match[1]);
    }
  }

  return null;
}

module.exports = {
  extractDriveFileId,
  extractDriveFileIds
};
