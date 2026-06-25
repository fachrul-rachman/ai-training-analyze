function summarizeTranscriptResult(transcriptResult) {
  return {
    success: transcriptResult.success === true,
    file_count: transcriptResult.file_count || 0,
    total_chunk_count: transcriptResult.total_chunk_count || 0,
    transcript_storage: 'not_stored_in_sheet',
    files: Array.isArray(transcriptResult.files)
      ? transcriptResult.files.map((file) => ({
        file_index: file.file_index,
        file_name: file.file_name,
        success: file.success === true,
        chunk_count: file.chunk_count || 0
      }))
      : []
  };
}

module.exports = {
  summarizeTranscriptResult
};
