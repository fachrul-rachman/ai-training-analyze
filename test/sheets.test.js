const assert = require('node:assert/strict');
const test = require('node:test');
const { columnLetter, quoteSheetName, rowToObject } = require('../src/google/sheets');

test('quotes sheet names for Google Sheets ranges', () => {
  assert.equal(quoteSheetName("Form Responses 1"), "'Form Responses 1'");
  assert.equal(quoteSheetName("Owner's Sheet"), "'Owner''s Sheet'");
});

test('converts zero-based column index to sheet column letters', () => {
  assert.equal(columnLetter(0), 'A');
  assert.equal(columnLetter(25), 'Z');
  assert.equal(columnLetter(26), 'AA');
});

test('maps row values to header object with missing cells as empty strings', () => {
  const result = rowToObject(['A', 'B', 'C'], ['one']);

  assert.deepEqual(result, {
    A: 'one',
    B: '',
    C: ''
  });
});
