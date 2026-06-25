const assert = require('node:assert/strict');
const test = require('node:test');
const { logError, logInfo } = require('../src/utils/logger');

test('logger redacts sensitive metadata keys from info logs', () => {
  const original = console.log;
  let output = '';
  console.log = (value) => {
    output = value;
  };

  try {
    logInfo('message', {
      sessionId: 'SESSION-1',
      apiKey: 'secret'
    });
  } finally {
    console.log = original;
  }

  assert.match(output, /SESSION-1/);
  assert.doesNotMatch(output, /secret/);
});

test('logger writes error logs', () => {
  const original = console.error;
  let output = '';
  console.error = (value) => {
    output = value;
  };

  try {
    logError('bad thing');
  } finally {
    console.error = original;
  }

  assert.equal(output, '[ERROR] bad thing');
});
