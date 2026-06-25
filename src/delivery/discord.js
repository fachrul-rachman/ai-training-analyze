function selectDiscordWebhook(sessionType, { trainingWebhookUrl, meetingWebhookUrl }) {
  const normalized = String(sessionType || '').trim().toLowerCase();
  if (normalized === 'training') {
    return trainingWebhookUrl;
  }
  if (normalized === 'meeting') {
    return meetingWebhookUrl;
  }
  throw new Error(`Cannot select Discord webhook for session type: ${sessionType}`);
}

function buildDiscordEmbed({ row, aiReview, pdfUrl }) {
  const sessionType = String(row.Jenis || aiReview.session_type || '').trim().toLowerCase();
  const basic = aiReview.basic_output;
  const titlePrefix = sessionType === 'meeting' ? 'Meeting Review' : 'Training Review';
  const sessionTitle = sessionType === 'meeting'
    ? 'Meeting'
    : row['Modul Training'] || 'Training';
  const fields = [
    { name: '\u2139\ufe0f Detail Sesi', value: sessionDetailField({ row, basic }), inline: false },
    { name: '\u2705 Good Points', value: bulletListField(basic.good_points || basic.discussion_strengths), inline: false },
    { name: '\ud83d\udca1 Improvements', value: bulletListField(basic.improvement_points || basic.coaching_improvements), inline: false },
    { name: '\ud83c\udfaf Next Actions', value: numberedListField(basic.next_actions), inline: false }
  ];

  const redFlags = basic.red_flags || [];
  if (redFlags.length > 0) {
    fields.splice(3, 0, { name: '\ud83d\udea9 Red Flags', value: bulletListField(redFlags), inline: false });
  }

  return {
    title: `\ud83d\udccb ${titlePrefix} \u2013 ${sessionTitle}`,
    color: colorForQuality(basic.quality_indicator),
    fields: fields.map((field) => ({
      ...field,
      value: truncate(field.value, 1024)
    })),
    footer: {
      text: row['Session ID'] || ''
    }
  };
}

function buildDiscordPayload({ row, aiReview, pdfUrl }) {
  const payload = {
    embeds: [buildDiscordEmbed({ row, aiReview, pdfUrl })]
  };

  if (!isBlank(pdfUrl)) {
    payload.components = [{
      type: 1,
      components: [{
        type: 2,
        style: 5,
        label: 'Lihat Summary PDF',
        url: pdfUrl
      }]
    }];
  }

  return payload;
}

async function deliverDiscordCard({ webhookUrl, row, aiReview, pdfUrl, fetchImpl = fetch }) {
  const response = await fetchImpl(buildDiscordWebhookUrl(webhookUrl), {
    method: 'POST',
    headers: {
      'content-type': 'application/json'
    },
    body: JSON.stringify(buildDiscordPayload({ row, aiReview, pdfUrl }))
  });

  if (!response.ok) {
    const body = typeof response.text === 'function' ? await response.text() : '';
    throw new Error(`Discord delivery failed with HTTP ${response.status}: ${body.slice(0, 500)}`);
  }

  let json = {};
  try {
    json = typeof response.json === 'function' ? await response.json() : {};
  } catch {
    json = {};
  }

  return {
    discord_message_id: json.id || null,
    payload_count: 1
  };
}

function buildDiscordWebhookUrl(webhookUrl) {
  const url = new URL(webhookUrl);
  url.searchParams.set('wait', 'true');
  url.searchParams.set('with_components', 'true');
  return url.toString();
}

function sessionDetailField({ row, basic }) {
  return [
    `\ud83d\udc64 **Trainer** \u2014 ${safeField(row['Nama Trainer'])}`,
    `\ud83d\udcc5 **Tanggal** \u2014 ${formatDisplayDate(row.Tanggal)}`,
    `\ud83c\udff7\ufe0f **Quality** \u2014 ${safeField(basic.quality_indicator)}`,
    `\ud83d\udcca **Confidence** \u2014 ${confidenceLabel(basic.confidence)}`
  ].join('\n');
}

function safeField(value) {
  const text = value == null ? '' : String(value).trim();
  return text || '-';
}

function isBlank(value) {
  return value == null || String(value).trim() === '';
}

function bulletListField(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return '-';
  }
  return items.map((item) => `\u2022 ${item}`).join('\n');
}

function numberedListField(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return '-';
  }
  return items.map((item, index) => `**${index + 1}.** ${item}`).join('\n');
}

function confidenceLabel(confidence) {
  switch (confidence) {
    case 'High':
      return '\ud83d\udfe2 High';
    case 'Medium':
      return '\ud83d\udfe1 Medium';
    case 'Low':
      return '\ud83d\udd34 Low';
    default:
      return safeField(confidence);
  }
}

function formatDisplayDate(value) {
  const text = safeField(value);
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return text;
  }

  const monthNames = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember'
  ];
  const monthIndex = Number.parseInt(match[2], 10) - 1;
  if (monthIndex < 0 || monthIndex >= monthNames.length) {
    return text;
  }

  return `${Number.parseInt(match[3], 10)} ${monthNames[monthIndex]} ${match[1]}`;
}

function truncate(value, maxLength) {
  const text = safeField(value);
  return text.length <= maxLength ? text : text.slice(0, maxLength - 3) + '...';
}

function colorForQuality(quality) {
  switch (quality) {
    case 'OK':
      return 0x2ecc71;
    case 'Needs Improvement':
      return 0xf1c40f;
    case 'Needs Human Review':
      return 0xe67e22;
    case 'Insufficient Evidence':
      return 0x95a5a6;
    default:
      return 0x3498db;
  }
}

module.exports = {
  buildDiscordEmbed,
  buildDiscordPayload,
  buildDiscordWebhookUrl,
  deliverDiscordCard,
  selectDiscordWebhook
};
