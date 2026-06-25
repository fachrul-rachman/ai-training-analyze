const OpenAI = require('openai');

function createOpenAIClient(config) {
  return new OpenAI({
    apiKey: config.openaiApiKey
  });
}

module.exports = {
  createOpenAIClient
};
