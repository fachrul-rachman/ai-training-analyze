const { writeInvalidAiResponse } = require('./debug');

const QUALITY_INDICATORS = new Set(['OK', 'Needs Improvement', 'Needs Human Review', 'Insufficient Evidence']);
const CONFIDENCE_LEVELS = new Set(['High', 'Medium', 'Low']);

const AI_REVIEW_JSON_SCHEMA = {
  type: 'object',
  required: [
    'session_type',
    'basic_output',
    'summary_output'
  ],
  properties: {
    session_type: { type: 'string', enum: ['training', 'meeting'] },
    basic_output: { type: 'object' },
    summary_output: { type: 'object' }
  }
};

function buildReviewPayload({ row, contextResult, transcriptResult }) {
  const sessionType = String(row.Jenis || '').trim().toLowerCase();
  const modulOrKey = sessionType === 'meeting'
    ? 'Meeting'
    : String(row['Modul Training'] || '').trim();

  return {
    metadata: {
      session_type: sessionType,
      modul_or_key: modulOrKey,
      tanggal: row.Tanggal || '',
      trainer_name: row['Nama Trainer'] || '',
      lokasi: row['Lokasi Training'] || '',
      jumlah_peserta: row['Jumlah Peserta'] || '',
      email: row['Email Address'] || ''
    },
    instruction: [
      'Anda adalah AI Coach Review Assistant.',
      'Tulis dalam Bahasa Indonesia.',
      'Gunakan bahasa coaching yang konstruktif, bukan menghakimi.',
      'Gunakan transcript dan context sebagai evidence.',
      'Jangan mengarang bukti.',
      'Return valid JSON only.'
    ].join(' '),
    context: {
      prompt: contextResult.context?.prompt || '',
      rubric: contextResult.context?.rubric || '',
      manual_book: contextResult.context?.manual_book || '',
      business_knowledge: contextResult.context?.business_knowledge || '',
      basic_output_template: contextResult.context?.basic_output_template || '',
      summary_output_template: contextResult.context?.summary_output_template || '',
      training_material: contextResult.context?.training_material || ''
    },
    transcript_result: transcriptResult,
    output_schema: AI_REVIEW_JSON_SCHEMA
  };
}

async function generateAiReview({
  openaiClient,
  model,
  row,
  contextResult,
  transcriptResult,
  debugAiResponse = false,
  debugDir,
  debugWriter = writeInvalidAiResponse
}) {
  const payload = buildReviewPayload({ row, contextResult, transcriptResult });
  const messages = [
    {
      role: 'system',
      content: 'You are an AI Coach Review Assistant. Return valid JSON only. Do not include markdown or commentary outside JSON.'
    },
    {
      role: 'user',
      content: JSON.stringify(payload)
    }
  ];

  let lastError;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const completion = await openaiClient.chat.completions.create({
      model,
      messages,
      temperature: 0.2,
      response_format: {
        type: 'json_object'
      }
    });

    const content = completion.choices?.[0]?.message?.content;

    try {
      return parseAiReviewJson(content);
    } catch (error) {
      lastError = await attachAiDebugPath({
        error,
        debugAiResponse,
        debugDir,
        debugWriter,
        row,
        attempt,
        content
      });
      messages.push({
        role: 'assistant',
        content: content || ''
      });
      messages.push({
        role: 'user',
        content: 'Previous response was invalid. Return only valid JSON that matches the required schema.'
      });
    }
  }

  throw lastError;
}

async function attachAiDebugPath({ error, debugAiResponse, debugDir, debugWriter, row, attempt, content }) {
  if (!debugAiResponse || !content) {
    return error;
  }

  const sessionId = row?.['Session ID'] || row?.sessionId || row?.session_id || '';
  try {
    const savedPath = await debugWriter({
      debugDir,
      sessionId,
      attempt,
      content,
      errorMessage: error.message
    });
    return new Error(`${error.message} | AI debug response saved to ${savedPath}`);
  } catch (debugError) {
    return new Error(`${error.message} | failed to save AI debug response: ${debugError.message}`);
  }
}

function parseAiReviewJson(content) {
  try {
    return validateAiReview(JSON.parse(content));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`OpenAI returned invalid JSON: ${error.message}`);
    }
    throw error;
  }
}

function validateAiReview(review) {
  if (!review || typeof review !== 'object' || Array.isArray(review)) {
    throw new Error('AI review must be a JSON object');
  }

  for (const field of AI_REVIEW_JSON_SCHEMA.required) {
    if (!(field in review)) {
      throw new Error(`AI review missing required field: ${field}`);
    }
  }

  if (!['training', 'meeting'].includes(review.session_type)) {
    throw new Error(`Invalid AI review session_type: ${review.session_type}`);
  }

  validateBasicOutput(review.basic_output, review.session_type);
  validateSummaryOutput(review.summary_output);

  return review;
}

function validateBasicOutput(basicOutput, sessionType) {
  if (!basicOutput || typeof basicOutput !== 'object' || Array.isArray(basicOutput)) {
    throw new Error('AI review basic_output must be a JSON object');
  }

  for (const field of ['quality_indicator', 'confidence', 'quick_summary', 'red_flags', 'next_actions']) {
    if (!(field in basicOutput)) {
      throw new Error(`AI review basic_output missing required field: ${field}`);
    }
  }

  if (!QUALITY_INDICATORS.has(basicOutput.quality_indicator)) {
    throw new Error(`Invalid AI review quality_indicator: ${basicOutput.quality_indicator}`);
  }

  if (!CONFIDENCE_LEVELS.has(basicOutput.confidence)) {
    throw new Error(`Invalid AI review confidence: ${basicOutput.confidence}`);
  }

  if (typeof basicOutput.quick_summary !== 'string' || basicOutput.quick_summary.trim() === '') {
    throw new Error('AI review basic_output field quick_summary must be a non-empty string');
  }

  normalizeBasicOutputAliases(basicOutput, sessionType);

  const arrayFields = sessionType === 'meeting'
    ? ['discussion_strengths', 'coaching_improvements', 'main_issues', 'red_flags', 'next_actions']
    : ['good_points', 'improvement_points', 'red_flags', 'next_actions'];

  for (const field of arrayFields) {
    basicOutput[field] = normalizeStringArray(basicOutput[field]);
    if (!Array.isArray(basicOutput[field])) {
      throw new Error(`AI review basic_output field ${field} must be an array`);
    }
  }
}

function normalizeBasicOutputAliases(basicOutput, sessionType) {
  if (sessionType === 'training') {
    copyAliasIfMissing(basicOutput, 'good_points', 'discussion_strengths');
    copyAliasIfMissing(basicOutput, 'improvement_points', 'coaching_improvements');
    return;
  }

  copyAliasIfMissing(basicOutput, 'discussion_strengths', 'good_points');
  copyAliasIfMissing(basicOutput, 'coaching_improvements', 'improvement_points');
}

function copyAliasIfMissing(target, expectedField, aliasField) {
  if (!(expectedField in target) && aliasField in target) {
    target[expectedField] = target[aliasField];
  }
}

function normalizeStringArray(value) {
  if (Array.isArray(value)) {
    return value;
  }

  if (typeof value === 'string') {
    return value
      .split(/\r?\n|;/)
      .map((item) => item.replace(/^[-*\d.)\s]+/, '').trim())
      .filter(Boolean);
  }

  return value;
}

function validateSummaryOutput(summaryOutput) {
  if (!summaryOutput || typeof summaryOutput !== 'object' || Array.isArray(summaryOutput)) {
    throw new Error('AI review summary_output must be a JSON object');
  }

  if (typeof summaryOutput.executive_summary !== 'string' || summaryOutput.executive_summary.trim() === '') {
    throw new Error('AI review summary_output field executive_summary must be a non-empty string');
  }
}

module.exports = {
  AI_REVIEW_JSON_SCHEMA,
  buildReviewPayload,
  generateAiReview,
  parseAiReviewJson,
  validateAiReview,
  validateBasicOutput,
  validateSummaryOutput,
  normalizeBasicOutputAliases,
  normalizeStringArray
};
