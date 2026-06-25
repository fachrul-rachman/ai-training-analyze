const assert = require('node:assert/strict');
const test = require('node:test');
const {
  buildDiscordEmbed,
  buildDiscordPayload,
  buildDiscordWebhookUrl,
  deliverDiscordCard,
  selectDiscordWebhook
} = require('../src/delivery/discord');

function aiReview() {
  return {
    session_type: 'training',
    basic_output: {
      quality_indicator: 'OK',
      confidence: 'High',
      quick_summary: 'Ringkasan singkat.',
      good_points: ['Bagus'],
      improvement_points: ['Perbaiki'],
      red_flags: [],
      next_actions: ['Action']
    }
  };
}

test('selects Discord webhook by session type', () => {
  assert.equal(selectDiscordWebhook('training', {
    trainingWebhookUrl: 'training-url',
    meetingWebhookUrl: 'meeting-url'
  }), 'training-url');
  assert.equal(selectDiscordWebhook('meeting', {
    trainingWebhookUrl: 'training-url',
    meetingWebhookUrl: 'meeting-url'
  }), 'meeting-url');
  assert.throws(
    () => selectDiscordWebhook('other', {
      trainingWebhookUrl: 'training-url',
      meetingWebhookUrl: 'meeting-url'
    }),
    /Cannot select Discord webhook/
  );
});

test('builds Discord embed card using grouped session details', () => {
  const embed = buildDiscordEmbed({
    row: {
      'Session ID': 'TRAINING-1',
      'Nama Trainer': 'Trainer',
      'Modul Training': 'A1',
      Tanggal: '2026-06-24',
      Jenis: 'training'
    },
    aiReview: aiReview(),
    pdfUrl: 'https://cdn.example.com/summaries/TRAINING-1-summary.pdf'
  });

  assert.equal(embed.title, '📋 Training Review – A1');
  assert.equal(embed.description, undefined);
  assert.equal(embed.url, undefined);
  assert.deepEqual(embed.fields.map((field) => field.name), [
    'ℹ️ Detail Sesi',
    '✅ Good Points',
    '💡 Improvements',
    '🎯 Next Actions'
  ]);
  assert.match(embed.fields[0].value, /👤 \*\*Trainer\*\* — Trainer/);
  assert.match(embed.fields[0].value, /📅 \*\*Tanggal\*\* — 24 Juni 2026/);
  assert.match(embed.fields[0].value, /🏷️ \*\*Quality\*\* — OK/);
  assert.match(embed.fields[0].value, /📊 \*\*Confidence\*\* — 🟢 High/);
  assert.equal(embed.fields.find((field) => field.name === '✅ Good Points').value, '• Bagus');
  assert.equal(embed.fields.find((field) => field.name === '🎯 Next Actions').value, '**1.** Action');
});

test('builds payload with Summary PDF button', () => {
  const payload = buildDiscordPayload({
    row: {
      'Session ID': 'TRAINING-1',
      'Nama Trainer': 'Trainer',
      Jenis: 'training'
    },
    aiReview: aiReview(),
    pdfUrl: 'https://cdn.example.com/summaries/TRAINING-1-summary.pdf'
  });

  assert.equal(payload.embeds.length, 1);
  assert.deepEqual(payload.components, [{
    type: 1,
    components: [{
      type: 2,
      style: 5,
      label: 'Lihat Summary PDF',
      url: 'https://cdn.example.com/summaries/TRAINING-1-summary.pdf'
    }]
  }]);
});

test('builds webhook URL with components enabled', () => {
  const url = buildDiscordWebhookUrl('https://discord.com/api/webhooks/id/token?thread_id=thread');

  assert.equal(url, 'https://discord.com/api/webhooks/id/token?thread_id=thread&wait=true&with_components=true');
});

test('builds meeting embed with red flags and meeting fields', () => {
  const embed = buildDiscordEmbed({
    row: {
      'Session ID': 'MEETING-1',
      'Nama Trainer': 'Trainer',
      Tanggal: '2026-06-24',
      Jenis: 'meeting'
    },
    aiReview: {
      session_type: 'meeting',
      basic_output: {
        quality_indicator: 'Needs Human Review',
        confidence: 'Low',
        quick_summary: 'Meeting summary',
        discussion_strengths: ['Mendengar isu'],
        coaching_improvements: ['Perlu follow up'],
        main_issues: ['Issue utama'],
        red_flags: ['Klaim perlu dicek'],
        next_actions: ['Follow up']
      }
    },
    pdfUrl: 'https://drive.google.com/file/d/pdf/view'
  });

  assert.match(embed.title, /Meeting Review/);
  assert.match(embed.fields[0].value, /🔴 Low/);
  assert.equal(embed.fields.some((field) => field.name === '🚩 Red Flags'), true);
});

test('builds Discord embed fallback labels for medium confidence and empty lists', () => {
  const embed = buildDiscordEmbed({
    row: {
      'Session ID': 'TRAINING-2',
      'Nama Trainer': '',
      'Modul Training': '',
      Tanggal: '',
      Jenis: 'training'
    },
    aiReview: {
      session_type: 'training',
      basic_output: {
        quality_indicator: 'Insufficient Evidence',
        confidence: 'Medium',
        quick_summary: '',
        good_points: [],
        improvement_points: [],
        red_flags: [],
        next_actions: []
      }
    },
    pdfUrl: 'https://cdn.example.com/summary.pdf'
  });

  assert.equal(embed.color, 0x95a5a6);
  assert.match(embed.fields[0].value, /Trainer\*\* — -/);
  assert.match(embed.fields[0].value, /🟡 Medium/);
  assert.equal(embed.fields.find((field) => field.name === '✅ Good Points').value, '-');
  assert.equal(embed.fields.find((field) => field.name === '🎯 Next Actions').value, '-');
});

test('posts Discord webhook payload and returns delivery metadata', async () => {
  const requests = [];
  const result = await deliverDiscordCard({
    webhookUrl: 'https://discord.com/api/webhooks/test',
    row: {
      'Session ID': 'TRAINING-1',
      'Nama Trainer': 'Trainer',
      Jenis: 'training'
    },
    aiReview: aiReview(),
    pdfUrl: 'https://drive.google.com/file/d/pdf/view',
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return {
        ok: true,
        status: 200,
        async json() {
          return { id: 'discord-message-id' };
        },
        async text() {
          return '';
        }
      };
    }
  });

  const body = JSON.parse(requests[0].options.body);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'https://discord.com/api/webhooks/test?wait=true&with_components=true');
  assert.equal(body.embeds.length, 1);
  assert.equal(body.components[0].components[0].label, 'Lihat Summary PDF');
  assert.equal(result.discord_message_id, 'discord-message-id');
  assert.equal(result.payload_count, 1);
});

test('fails clearly when Discord webhook returns non-2xx', async () => {
  await assert.rejects(
    () => deliverDiscordCard({
      webhookUrl: 'https://discord.com/api/webhooks/test',
      row: { Jenis: 'training' },
      aiReview: aiReview(),
      pdfUrl: 'https://drive.google.com/file/d/pdf/view',
      fetchImpl: async () => ({
        ok: false,
        status: 400,
        async text() {
          return 'bad request';
        }
      })
    }),
    /Discord delivery failed with HTTP 400/
  );
});
