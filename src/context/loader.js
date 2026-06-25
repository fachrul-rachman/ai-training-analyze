const { extractDriveFileIds } = require('../utils/driveIds');
const { isBlank } = require('../utils/text');
const { DEFAULT_MATERIAL_MAX_CHARS, buildMaterialContext } = require('./material');

const CONFIG_HEADERS = [
  'Type',
  'Key',
  'Manual Book',
  'Rubric',
  'Prompt',
  'Basic Output',
  'Summary Output'
];

function assertConfigHeaders(headers) {
  const missing = CONFIG_HEADERS.filter((header) => !headers.includes(header));
  if (missing.length > 0) {
    throw new Error(`Missing required config headers: ${missing.join(', ')}`);
  }
}

function findConfigMapping(configRows, type, key) {
  const normalizedType = String(type || '').trim().toLowerCase();
  const trimmedKey = String(key || '').trim();
  const mapping = configRows.find((row) => (
    String(row.Type || '').trim().toLowerCase() === normalizedType
    && String(row.Key || '').trim() === trimmedKey
  ));

  if (!mapping) {
    throw new Error(`Config mapping not found for Type="${normalizedType}" Key="${trimmedKey}"`);
  }

  return mapping;
}

function resolveRequiredContextFiles(mapping, sessionType, driveFiles) {
  const normalizedType = String(sessionType || '').trim().toLowerCase();

  return {
    rubric: requireContextFile(driveFiles, mapping.Rubric, 'Rubric'),
    prompt: requireContextFile(driveFiles, mapping.Prompt, 'Prompt'),
    basic_output_template: requireContextFile(driveFiles, mapping['Basic Output'], 'Basic Output'),
    summary_output_template: requireContextFile(driveFiles, mapping['Summary Output'], 'Summary Output'),
    business_knowledge: requireContextFile(driveFiles, 'Business Knowledge.md', 'Business Knowledge'),
    manual_book: normalizedType === 'training'
      ? requireContextFile(driveFiles, mapping['Manual Book'], 'Manual Book')
      : null
  };
}

function requireContextFile(driveFiles, fileName, label) {
  if (isBlank(fileName)) {
    throw new Error(`Required context file missing: ${label}`);
  }

  const trimmedName = String(fileName).trim();
  const file = findFileByName(driveFiles, trimmedName);

  if (!file) {
    throw new Error(`Required context file missing: ${label} ${trimmedName}`);
  }

  return file;
}

function findFileByName(driveFiles, fileName) {
  const trimmedName = String(fileName || '').trim();
  return driveFiles.find((file) => String(file.name || '').trim() === trimmedName) || null;
}

function getSessionContextKey(row) {
  const sessionType = String(row.Jenis || '').trim().toLowerCase();

  if (sessionType === 'training') {
    return String(row['Modul Training'] || '').trim();
  }

  if (sessionType === 'meeting') {
    return 'Meeting';
  }

  throw new Error(`Jenis must be training or meeting, got "${row.Jenis}"`);
}

async function loadSessionContext({
  row,
  configRows,
  driveFiles,
  driveReader,
  materialMaxChars = DEFAULT_MATERIAL_MAX_CHARS
}) {
  const sessionType = String(row.Jenis || '').trim().toLowerCase();
  const modulOrKey = getSessionContextKey(row);
  const mapping = findConfigMapping(configRows, sessionType, modulOrKey);
  const files = resolveRequiredContextFiles(mapping, sessionType, driveFiles);
  const warnings = [];

  const context = {
    prompt: await driveReader.readFileText(files.prompt),
    rubric: await driveReader.readFileText(files.rubric),
    manual_book: files.manual_book ? await driveReader.readFileText(files.manual_book) : '',
    business_knowledge: await driveReader.readFileText(files.business_knowledge),
    basic_output_template: await driveReader.readFileText(files.basic_output_template),
    summary_output_template: await driveReader.readFileText(files.summary_output_template),
    training_material: ''
  };

  if (!isBlank(row['Materi Training'])) {
    const materialFileIds = extractDriveFileIds(row['Materi Training']);

    try {
      context.training_material = await buildMaterialContext({
        fileIds: materialFileIds,
        driveReader,
        maxChars: materialMaxChars,
        warnings
      });
    } catch (error) {
      warnings.push(`Optional Materi Training could not be processed: ${error.message}`);
    }
  }

  return {
    sessionType,
    modulOrKey,
    mapping,
    files,
    context,
    warnings
  };
}

module.exports = {
  CONFIG_HEADERS,
  assertConfigHeaders,
  findConfigMapping,
  findFileByName,
  getSessionContextKey,
  loadSessionContext,
  resolveRequiredContextFiles
};
