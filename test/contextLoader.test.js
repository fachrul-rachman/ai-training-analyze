const assert = require('node:assert/strict');
const test = require('node:test');
const {
  CONFIG_HEADERS,
  assertConfigHeaders,
  findConfigMapping,
  getSessionContextKey,
  loadSessionContext,
  resolveRequiredContextFiles
} = require('../src/context/loader');

function driveFiles() {
  return [
    { id: 'rubric-training', name: 'Rubric_Training.md', mimeType: 'text/markdown' },
    { id: 'rubric-meeting', name: 'Rubric_Meeting.md', mimeType: 'text/markdown' },
    { id: 'prompt', name: 'prompts.md', mimeType: 'text/markdown' },
    { id: 'training-basic', name: 'training_basic_discord.md', mimeType: 'text/markdown' },
    { id: 'training-summary', name: 'training_summary_discord.md', mimeType: 'text/markdown' },
    { id: 'meeting-basic', name: 'meeting_basic_discord.md', mimeType: 'text/markdown' },
    { id: 'meeting-summary', name: 'meeting_summary_discord.md', mimeType: 'text/markdown' },
    { id: 'business', name: 'Business Knowledge.md', mimeType: 'text/markdown' },
    { id: 'manual-a1', name: 'A1-Paradigma.md', mimeType: 'text/markdown' },
    { id: 'material-1', name: 'trainer-material.md', mimeType: 'text/markdown' }
  ];
}

function configRows() {
  return [
    {
      Type: 'training',
      Key: 'A1-Paradigma',
      'Manual Book': 'A1-Paradigma.md',
      Rubric: 'Rubric_Training.md',
      Prompt: 'prompts.md',
      'Basic Output': 'training_basic_discord.md',
      'Summary Output': 'training_summary_discord.md'
    },
    {
      Type: 'meeting',
      Key: 'Meeting',
      'Manual Book': '',
      Rubric: 'Rubric_Meeting.md',
      Prompt: 'prompts.md',
      'Basic Output': 'meeting_basic_discord.md',
      'Summary Output': 'meeting_summary_discord.md'
    }
  ];
}

function trainingRow(overrides = {}) {
  return {
    Jenis: 'Training',
    'Modul Training': 'A1-Paradigma',
    'Materi Training': '',
    ...overrides
  };
}

function createFakeDriveReader(contents = {}) {
  return {
    async getFileMetadata(fileId) {
      return driveFiles().find((file) => file.id === fileId) || { id: fileId, name: fileId, mimeType: 'text/plain' };
    },
    async readFileText(fileOrId) {
      const fileId = typeof fileOrId === 'string' ? fileOrId : fileOrId.id;
      return contents[fileId] || `content:${fileId}`;
    }
  };
}

test('finds training config by normalized type and exact trimmed key', () => {
  const result = findConfigMapping(configRows(), 'Training', 'A1-Paradigma');

  assert.equal(result.Key, 'A1-Paradigma');
});

test('detects missing config headers', () => {
  assert.throws(
    () => assertConfigHeaders(CONFIG_HEADERS.filter((header) => header !== 'Prompt')),
    /Missing required config headers: Prompt/
  );
});

test('does not fuzzy match config keys', () => {
  assert.throws(
    () => findConfigMapping(configRows(), 'training', 'A1 Paradigma'),
    /Config mapping not found/
  );
});

test('resolves required context files for training', () => {
  const mapping = findConfigMapping(configRows(), 'training', 'A1-Paradigma');
  const result = resolveRequiredContextFiles(mapping, 'training', driveFiles());

  assert.equal(result.rubric.name, 'Rubric_Training.md');
  assert.equal(result.manual_book.name, 'A1-Paradigma.md');
  assert.equal(result.business_knowledge.name, 'Business Knowledge.md');
});

test('does not require manual book for meeting', () => {
  const mapping = findConfigMapping(configRows(), 'meeting', 'Meeting');
  const result = resolveRequiredContextFiles(mapping, 'meeting', driveFiles());

  assert.equal(result.manual_book, null);
  assert.equal(result.rubric.name, 'Rubric_Meeting.md');
});

test('uses Meeting as config key for meeting sessions', () => {
  assert.equal(getSessionContextKey({ Jenis: 'Meeting', 'Modul Training': '' }), 'Meeting');
});

test('fails unknown session type while deriving context key', () => {
  assert.throws(
    () => getSessionContextKey({ Jenis: 'coaching' }),
    /Jenis must be training or meeting/
  );
});

test('fails when required context file is missing', () => {
  const mapping = findConfigMapping(configRows(), 'training', 'A1-Paradigma');
  const files = driveFiles().filter((file) => file.name !== 'A1-Paradigma.md');

  assert.throws(
    () => resolveRequiredContextFiles(mapping, 'training', files),
    /Required context file missing: Manual Book A1-Paradigma.md/
  );
});

test('loads training context including optional uploaded material', async () => {
  const result = await loadSessionContext({
    row: trainingRow({
      'Materi Training': 'https://drive.google.com/open?id=material-1'
    }),
    configRows: configRows(),
    driveFiles: driveFiles(),
    driveReader: createFakeDriveReader({
      'material-1': 'uploaded material content'
    })
  });

  assert.equal(result.sessionType, 'training');
  assert.equal(result.modulOrKey, 'A1-Paradigma');
  assert.match(result.context.training_material, /file_name: trainer-material\.md/);
  assert.match(result.context.training_material, /extracted_text_preview:\nuploaded material content/);
  assert.deepEqual(result.warnings, []);
});

test('limits optional uploaded material before adding it to AI context', async () => {
  const result = await loadSessionContext({
    row: trainingRow({
      'Materi Training': 'https://drive.google.com/open?id=material-1'
    }),
    configRows: configRows(),
    driveFiles: driveFiles(),
    driveReader: {
      async getFileMetadata(fileId) {
        return { id: fileId, name: 'large-material.md', mimeType: 'text/markdown' };
      },
      async readFileText() {
        return 'X'.repeat(1000);
      }
    },
    materialMaxChars: 120
  });

  assert.equal(result.context.training_material.includes('X'.repeat(500)), false);
  assert.match(result.context.training_material, /extraction_status: extracted_text_truncated/);
  assert.match(result.warnings[0], /truncated/);
});

test('loads meeting context without manual book', async () => {
  const result = await loadSessionContext({
    row: {
      Jenis: 'Meeting',
      'Modul Training': '',
      'Materi Training': ''
    },
    configRows: configRows(),
    driveFiles: driveFiles(),
    driveReader: createFakeDriveReader()
  });

  assert.equal(result.sessionType, 'meeting');
  assert.equal(result.modulOrKey, 'Meeting');
  assert.equal(result.context.manual_book, '');
});

test('keeps processing with warning when optional material cannot be read', async () => {
  const driveReader = {
    async getFileMetadata(fileId) {
      return { id: fileId, name: 'trainer-material.md', mimeType: 'text/markdown' };
    },
    async readFileText(fileId) {
      const id = typeof fileId === 'string' ? fileId : fileId.id;
      if (id === 'material-1') {
        throw new Error('cannot read material');
      }
      return `content:${id}`;
    }
  };

  const result = await loadSessionContext({
    row: trainingRow({
      'Materi Training': 'https://drive.google.com/open?id=material-1'
    }),
    configRows: configRows(),
    driveFiles: driveFiles(),
    driveReader
  });

  assert.equal(result.context.training_material, '');
  assert.match(result.warnings[0], /Optional Materi Training could not be processed/);
});
