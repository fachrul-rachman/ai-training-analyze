const fs = require('fs/promises');
const path = require('path');

async function transcribeAudioChunks({ files, serviceUrl, apiKey, fetchImpl = fetch }) {
  const transcribedFiles = [];

  for (const file of files) {
    const transcribedChunks = [];

    for (const chunk of file.chunks) {
      const responseJson = await postAudioChunk({
        filePath: chunk.path,
        serviceUrl,
        apiKey,
        fetchImpl
      });

      transcribedChunks.push({
        chunkIndex: chunk.chunkIndex,
        transcript: extractTranscriptText(responseJson),
        raw: responseJson
      });
    }

    transcribedFiles.push({
      fileIndex: file.fileIndex,
      fileName: file.fileName,
      chunks: transcribedChunks
    });
  }

  return buildTranscriptResult(transcribedFiles);
}

async function postAudioChunk({ filePath, serviceUrl, apiKey, fetchImpl = fetch }) {
  const bytes = await fs.readFile(filePath);
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: getAudioMimeType(filePath) }), path.basename(filePath));

  const headers = {};
  if (apiKey) {
    headers['x-api-key'] = apiKey;
  }

  const response = await fetchImpl(serviceUrl, {
    method: 'POST',
    headers,
    body: form
  });

  if (!response.ok) {
    const body = typeof response.text === 'function' ? await response.text() : '';
    throw new Error(`Transcription request failed with HTTP ${response.status}: ${body.slice(0, 500)}`);
  }

  return response.json();
}

function getAudioMimeType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === '.mp3') {
    return 'audio/mpeg';
  }
  if (extension === '.wav') {
    return 'audio/wav';
  }
  if (extension === '.m4a') {
    return 'audio/mp4';
  }

  return 'application/octet-stream';
}

function extractTranscriptText(responseJson) {
  if (!responseJson || responseJson.success === false) {
    throw new Error(`Transcription service failed: ${responseJson?.error || 'unknown error'}`);
  }

  if (typeof responseJson.merged_transcript === 'string' && responseJson.merged_transcript.trim()) {
    return responseJson.merged_transcript;
  }

  const firstFileTranscript = responseJson.files?.find((file) => typeof file.transcript === 'string')?.transcript;
  if (firstFileTranscript && firstFileTranscript.trim()) {
    return firstFileTranscript;
  }

  if (typeof responseJson.text === 'string' && responseJson.text.trim()) {
    return responseJson.text;
  }

  throw new Error('Transcription service response did not include transcript text');
}

function buildTranscriptResult(transcribedFiles) {
  const files = transcribedFiles.map((file) => {
    const transcript = file.chunks
      .sort((a, b) => a.chunkIndex - b.chunkIndex)
      .map((chunk) => chunk.transcript)
      .join('\n\n');

    return {
      file_index: file.fileIndex,
      file_name: file.fileName,
      success: true,
      chunk_count: file.chunks.length,
      transcript
    };
  });

  return {
    success: true,
    file_count: files.length,
    total_chunk_count: files.reduce((sum, file) => sum + file.chunk_count, 0),
    merged_transcript: files
      .map((file) => `[FILE ${file.file_index}: ${file.file_name}]\n${file.transcript}`)
      .join('\n\n'),
    files
  };
}

module.exports = {
  buildTranscriptResult,
  extractTranscriptText,
  getAudioMimeType,
  postAudioChunk,
  transcribeAudioChunks
};
