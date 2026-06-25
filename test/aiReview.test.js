const assert = require('node:assert/strict');
const test = require('node:test');
const {
  buildReviewPayload,
  generateAiReview,
  parseAiReviewJson,
  validateAiReview
} = require('../src/ai/review');

function validAiReview(overrides = {}) {
  return {
    session_type: 'training',
    basic_output: {
      quality_indicator: 'OK',
      confidence: 'Medium',
      quick_summary: 'Ringkasan singkat.',
      good_points: ['Struktur jelas'],
      improvement_points: ['Tambahkan closing'],
      red_flags: [],
      next_actions: ['Tambahkan rangkuman 2 menit']
    },
    summary_output: {
      executive_summary: 'Ringkasan panjang.',
      manual_book_alignment: {
        status: 'Aligned',
        summary: 'Sesuai manual.',
        covered_topics: ['Topik A'],
        missing_topics: []
      },
      content_accuracy: { summary: 'Akurat.', strengths: [], concerns: [] },
      delivery_and_structure: { summary: 'Terstruktur.', strengths: [], improvements: [] },
      participant_engagement: { summary: 'Cukup.', observations: [], improvements: [] },
      question_handling: { summary: 'Cukup.', strengths: [], improvements: [] },
      risk_and_compliance: { has_red_flag: false, summary: 'Tidak ada red flag.', red_flags: [] },
      key_strengths: [{ point: 'Kuat', evidence: 'Evidence' }],
      improvement_areas: [{ point: 'Perbaikan', evidence: 'Evidence', recommendation: 'Rekomendasi' }],
      action_plan: [{ priority: 'Medium', action: 'Action', expected_result: 'Result' }],
      overall_notes: 'Catatan akhir.'
    },
    ...overrides
  };
}

test('builds review payload with metadata, context, and transcript', () => {
  const payload = buildReviewPayload({
    row: {
      Jenis: 'Training',
      'Modul Training': 'A1-Paradigma',
      Tanggal: '2026-06-12',
      'Nama Trainer': 'Trainer Name',
      'Lokasi Training': 'Jakarta',
      'Jumlah Peserta': '10',
      'Email Address': 'trainer@example.com'
    },
    contextResult: {
      context: {
        prompt: 'prompt',
        rubric: 'rubric',
        manual_book: 'manual',
        business_knowledge: 'knowledge',
        basic_output_template: 'basic',
        summary_output_template: 'summary',
        training_material: ''
      }
    },
    transcriptResult: {
      success: true,
      merged_transcript: 'transcript text'
    }
  });

  assert.equal(payload.metadata.session_type, 'training');
  assert.equal(payload.metadata.modul_or_key, 'A1-Paradigma');
  assert.equal(payload.context.manual_book, 'manual');
  assert.equal(payload.transcript_result.merged_transcript, 'transcript text');
});

test('validates required AI review shape and allowed values', () => {
  assert.deepEqual(validateAiReview(validAiReview()), validAiReview());
  assert.throws(
    () => validateAiReview(null),
    /AI review must be a JSON object/
  );
  assert.throws(
    () => validateAiReview(validAiReview({ session_type: 'workshop' })),
    /Invalid AI review session_type/
  );
  assert.throws(
    () => validateAiReview(validAiReview({
      basic_output: { ...validAiReview().basic_output, quality_indicator: 'Okay' }
    })),
    /Invalid AI review quality_indicator/
  );
  assert.throws(
    () => validateAiReview(validAiReview({
      basic_output: { ...validAiReview().basic_output, confidence: 'Certain' }
    })),
    /Invalid AI review confidence/
  );
  assert.throws(
    () => validateAiReview(validAiReview({
      basic_output: { ...validAiReview().basic_output, good_points: { point: 'Do better' } }
    })),
    /AI review basic_output field good_points must be an array/
  );
  const missing = validAiReview();
  delete missing.summary_output;
  assert.throws(
    () => validateAiReview(missing),
    /AI review missing required field: summary_output/
  );
  assert.throws(
    () => validateAiReview(validAiReview({
      summary_output: { ...validAiReview().summary_output, executive_summary: '' }
    })),
    /AI review summary_output field executive_summary must be a non-empty string/
  );
});

test('normalizes string list fields from AI into arrays', () => {
  const review = validateAiReview(validAiReview({
    basic_output: {
      ...validAiReview().basic_output,
      good_points: 'Struktur jelas\nContoh relevan',
      improvement_points: 'Tambahkan closing',
      red_flags: '',
      next_actions: 'Buat rangkuman akhir'
    }
  }));

  assert.deepEqual(review.basic_output.good_points, ['Struktur jelas', 'Contoh relevan']);
  assert.deepEqual(review.basic_output.improvement_points, ['Tambahkan closing']);
  assert.deepEqual(review.basic_output.red_flags, []);
  assert.deepEqual(review.basic_output.next_actions, ['Buat rangkuman akhir']);
});

test('normalizes meeting-style basic output aliases for training reviews', () => {
  const review = validateAiReview(validAiReview({
    basic_output: {
      quality_indicator: 'OK',
      confidence: 'High',
      quick_summary: 'Training memakai field meeting dari AI.',
      discussion_strengths: ['Trainer interaktif'],
      coaching_improvements: ['Perbanyak roleplay'],
      main_issues: ['Field ini diabaikan untuk training'],
      red_flags: [],
      next_actions: ['Review hasil praktek']
    }
  }));

  assert.deepEqual(review.basic_output.good_points, ['Trainer interaktif']);
  assert.deepEqual(review.basic_output.improvement_points, ['Perbanyak roleplay']);
  assert.deepEqual(review.basic_output.red_flags, []);
  assert.deepEqual(review.basic_output.next_actions, ['Review hasil praktek']);
});

test('parses valid JSON and rejects invalid JSON', () => {
  assert.equal(parseAiReviewJson(JSON.stringify(validAiReview())).basic_output.quality_indicator, 'OK');
  assert.throws(
    () => parseAiReviewJson('not json'),
    /OpenAI returned invalid JSON/
  );
});

test('generates AI review and retries once after invalid JSON', async () => {
  const calls = [];
  const openaiClient = {
    chat: {
      completions: {
        async create(request) {
          calls.push(request);
          return {
            choices: [{
              message: {
                content: calls.length === 1 ? 'not json' : JSON.stringify(validAiReview())
              }
            }]
          };
        }
      }
    }
  };

  const result = await generateAiReview({
    openaiClient,
    model: 'gpt-4.1',
    row: {
      Jenis: 'Training',
      'Modul Training': 'A1-Paradigma'
    },
    contextResult: {
      context: {}
    },
    transcriptResult: {
      merged_transcript: 'transcript'
    }
  });

  assert.equal(result.basic_output.quality_indicator, 'OK');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].temperature, 0.2);
  assert.equal(calls[0].response_format.type, 'json_object');
});

test('fails after retry when OpenAI keeps returning invalid JSON', async () => {
  const openaiClient = {
    chat: {
      completions: {
        async create() {
          return {
            choices: [{
              message: {
                content: 'not json'
              }
            }]
          };
        }
      }
    }
  };

  await assert.rejects(
    () => generateAiReview({
      openaiClient,
      model: 'gpt-4.1',
      row: { Jenis: 'Meeting' },
      contextResult: { context: {} },
      transcriptResult: { merged_transcript: 'transcript' }
    }),
    /OpenAI returned invalid JSON/
  );
});

test('saves invalid AI response when debug mode is enabled', async () => {
  const debugWrites = [];
  const openaiClient = {
    chat: {
      completions: {
        async create() {
          return {
            choices: [{
              message: {
                content: JSON.stringify(validAiReview({
                  basic_output: {
                    ...validAiReview().basic_output,
                    good_points: { point: 'Bentuk salah' }
                  }
                }))
              }
            }]
          };
        }
      }
    }
  };

  await assert.rejects(
    () => generateAiReview({
      openaiClient,
      model: 'gpt-4.1',
      row: { Jenis: 'Training', 'Session ID': 'TRAINING-1' },
      contextResult: { context: {} },
      transcriptResult: { merged_transcript: 'transcript' },
      debugAiResponse: true,
      debugDir: './tmp/ai-debug',
      debugWriter: async (entry) => {
        debugWrites.push(entry);
        return `C:\\tmp\\ai-debug\\${entry.sessionId}-attempt-${entry.attempt}.json`;
      }
    }),
    /AI debug response saved to C:\\tmp\\ai-debug\\TRAINING-1-attempt-2\.json/
  );

  assert.equal(debugWrites.length, 2);
  assert.equal(debugWrites[0].sessionId, 'TRAINING-1');
  assert.equal(debugWrites[0].attempt, 1);
  assert.match(debugWrites[0].content, /Bentuk salah/);
  assert.match(debugWrites[0].errorMessage, /good_points must be an array/);
});
