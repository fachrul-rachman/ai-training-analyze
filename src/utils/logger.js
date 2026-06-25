function logInfo(message, meta = {}) {
  console.log(formatLog('INFO', message, meta));
}

function logError(message, meta = {}) {
  console.error(formatLog('ERROR', message, meta));
}

function formatLog(level, message, meta) {
  const safeMeta = Object.entries(meta)
    .filter(([key]) => !/key|secret|token|credential|password/i.test(key))
    .reduce((acc, [key, value]) => {
      acc[key] = value;
      return acc;
    }, {});

  const suffix = Object.keys(safeMeta).length > 0 ? ` ${JSON.stringify(safeMeta)}` : '';
  return `[${level}] ${message}${suffix}`;
}

module.exports = {
  logError,
  logInfo
};
