const { loadEnv } = require('./config/env');
const { logError } = require('./utils/logger');
const { runPollingLoop } = require('./worker/runner');

async function main() {
  const config = loadEnv();
  await runPollingLoop(config);
}

if (require.main === module) {
  main().catch((error) => {
    logError('Startup failed', { error: error.message });
    process.exitCode = 1;
  });
}

module.exports = {
  main
};
