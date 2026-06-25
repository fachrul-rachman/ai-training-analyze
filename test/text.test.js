const assert = require('node:assert/strict');
const test = require('node:test');
const { isBlank, truncateText } = require('../src/utils/text');

test('detects blank values', () => {
  assert.equal(isBlank(null), true);
  assert.equal(isBlank('  '), true);
  assert.equal(isBlank('value'), false);
});

test('truncates long text and keeps short text unchanged', () => {
  assert.equal(truncateText('abcdef', 3), 'abc');
  assert.equal(truncateText('abc', 3), 'abc');
  assert.equal(truncateText(null, 3), '');
});
