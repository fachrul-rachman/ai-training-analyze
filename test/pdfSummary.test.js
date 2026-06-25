const assert = require('node:assert/strict');
const test = require('node:test');
const { flattenSummaryOutput, generateSummaryPdfBuffer } = require('../src/pdf/summary');

test('flattens nested summary output into readable sections', () => {
  const lines = flattenSummaryOutput({
    executive_summary: 'Ringkasan.',
    risk_and_compliance: {
      has_red_flag: false,
      summary: 'Tidak ada red flag.',
      red_flags: []
    },
    action_plan: [{
      priority: 'High',
      action: 'Perbaiki closing',
      expected_result: 'Lebih jelas'
    }]
  });

  assert.equal(lines.some((line) => line.includes('Executive Summary')), true);
  assert.equal(lines.some((line) => line.includes('Perbaiki closing')), true);
});

test('generates a valid PDF buffer', () => {
  const buffer = generateSummaryPdfBuffer({
    title: 'Training Review',
    metadata: {
      trainer_name: 'Trainer',
      date: '2026-06-24'
    },
    summaryOutput: {
      executive_summary: 'Ringkasan PDF.'
    }
  });

  assert.equal(buffer.subarray(0, 5).toString(), '%PDF-');
  assert.equal(buffer.includes(Buffer.from('%%EOF')), true);
});

test('flattens primitive and empty summary values safely', () => {
  const lines = flattenSummaryOutput({
    executive_summary: '',
    score: 1,
    has_issue: false,
    empty_items: [],
    notes: null
  });

  assert.equal(lines.some((line) => line.includes('Score: 1')), true);
  assert.equal(lines.some((line) => line.includes('Has Issue: false')), true);
  assert.equal(lines.some((line) => line.includes('Empty Items')), false);
});
