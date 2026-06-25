# AI Training Review Automation

Standalone Node.js worker for Google Sheet intake and status handling.

This repository is currently implemented through Module 5 only:

- Module 0: project setup
- Module 1: Google Sheet intake
- Module 2: Config sheet and Drive context loader
- Module 3: Audio download, ffmpeg normalization/chunking, transcription, and temp cleanup
- Module 4: AI review generation with strict JSON validation
- Module 5: Direct Discord card delivery with Cloudflare R2 PDF summary link

Direct Discord delivery is implemented. n8n is no longer used by the runtime delivery flow.

## Setup

1. Create a Google Cloud service account.
2. Enable the Google Sheets API.
3. Enable the Google Drive API.
4. Download the service account JSON key into this project, for example as `service-account.json`.
5. Share the Google Sheet with the service account email.
6. Share the Drive root folder and uploaded form files with the service account email.
7. Copy `.env.example` to `.env` and fill in the missing values.
8. Install dependencies:

```bash
npm install
```

9. Start the worker:

```bash
npm start
```

## Environment

Required values are documented in `.env.example`.

Defaults:

- `RESPONSE_SHEET_NAME=Form Responses 1`
- `CONFIG_SHEET_NAME=Config`
- `OPENAI_MODEL=gpt-4.1`
- `TEMP_DIR=./tmp`
- `POLL_INTERVAL_SECONDS=60`
- `DEBUG_AI_RESPONSE=false`
- `MATERIAL_MAX_CHARS=12000`

## Module 1 Behavior

The worker reads the response sheet, validates required headers, and normalizes new rows with empty `Status`.

Valid empty-status rows become `PENDING`.

Invalid empty-status rows become `FAILED` with a clear `Error`.

Rows already marked `PROCESSING`, `SENT`, or `FAILED` are not processed.

Rows marked `PENDING` load Config and Drive context files, download audio from Drive, normalize audio with ffmpeg, transcribe through the configured transcription service, generate AI review JSON with OpenAI, generate a plain PDF summary, upload the PDF to Cloudflare R2, send a Discord card with the PDF link, store transcript metadata, `ai_review`, and `discord_delivery` in `Result`, and move to `SENT`.

Full transcript text is not stored in Google Sheets because a single Sheet cell is limited to 50,000 characters. The full transcript is passed to OpenAI in memory during the same run, then discarded.

Rows with missing config, missing required context files, audio errors, ffmpeg errors, or transcription errors become `FAILED`.

## Module 2 Behavior

The worker reads the `Config` sheet and recursively scans `DRIVE_ROOT_FOLDER_ID`.

Training rows load:

- Rubric
- Prompt
- Basic Output template
- Summary Output template
- `Business Knowledge.md`
- Manual Book
- Optional `Materi Training`

Meeting rows load:

- Rubric
- Prompt
- Basic Output template
- Summary Output template
- `Business Knowledge.md`

Config lookup rules:

- `Type` is case-insensitive.
- `Key` is exact after trim.
- No fuzzy matching is used.

Optional `Materi Training` is converted into a bounded structured context before being sent to AI:

- text, Markdown, CSV, JSON, and Google Docs are extracted as text
- PPTX slide text is extracted without external dependencies
- PDF and legacy PPT are passed as metadata-only with warnings to avoid sending raw binary or huge extracted content into the AI prompt
- extracted material text is capped by `MATERIAL_MAX_CHARS`
- each file is labeled with `file_id`, `file_name`, `mime_type`, and `extraction_status`

## Module 3 Behavior

Audio links are read from `Rekaman Suara Training (WAJIB MP3)`.

Supported Drive link formats:

- `open?id=FILE_ID`
- `/file/d/FILE_ID`
- `/d/FILE_ID`

Multiple links may be separated by comma. File order is preserved.

ffmpeg target:

- mono
- 16 kHz by default
- mp3
- `32k` bitrate by default
- 10 minute chunks by default

By default, the worker sends the normalized full audio file to the transcription service because the configured service performs its own chunking and returns `total_chunk_count`.

Local ffmpeg chunking is available only when explicitly enabled:

```env
AUDIO_LOCAL_CHUNKING=true
```

The transcription service is called with:

- method: `POST`
- body: multipart form-data
- file field: `file`
- auth header: `x-api-key`

Required env:

```env
TRANSCRIBE_SERVICE_URL=https://transcribe.lestarimemorialpark.com/transcribe-audio
TRANSCRIBE_API_KEY=
AUDIO_LOCAL_CHUNKING=false
AUDIO_KEEP_TEMP_ON_FAILURE=false
TRANSCRIPT_CACHE_ENABLED=false
TRANSCRIPT_CACHE_DIR=
```

Successful Module 3 processing continues directly into AI review and delivery during the same worker run.

For faster repeated testing, temporarily enable local transcript cache:

```env
TRANSCRIPT_CACHE_ENABLED=true
```

When enabled, the first successful transcription is stored under `TEMP_DIR/transcript-cache` unless `TRANSCRIPT_CACHE_DIR` is set. Later runs with the same `Session ID` and audio file IDs reuse that cached transcript and skip audio download, ffmpeg normalization, and transcription. Set it back to `false` after testing if you always want fresh transcription.

## Module 4 Behavior

The worker calls OpenAI using `OPENAI_MODEL`.

AI review rules:

- JSON output only
- Indonesian coaching tone
- no unsupported evidence
- one retry if OpenAI returns invalid JSON
- validated fields: `session_type`, object `basic_output`, and object `summary_output`
- `basic_output` follows the configured basic output template and is used for the Discord card
- `summary_output` follows the configured summary output template and is rendered into PDF

For debugging invalid AI JSON, temporarily set:

```env
DEBUG_AI_RESPONSE=true
```

If AI validation still fails after retry, the Sheet `Error` value will include a local debug file path under `TEMP_DIR/ai-debug`. That file contains the raw AI response and validation error. Set the value back to `false` after debugging.

## Module 5 Behavior

The worker renders `summary_output` into a plain PDF, uploads it to Cloudflare R2, then sends one Discord embed/card to the correct webhook.

Rules:

- `training` rows go to `DISCORD_TRAINING_WEBHOOK_URL`
- `meeting` rows go to `DISCORD_MEETING_WEBHOOK_URL`
- Discord card content comes from `basic_output`
- Discord card includes the Cloudflare R2 public PDF link
- PDF object is uploaded as `{CLOUDFLARE_R2_PREFIX}/{Session ID}-summary.pdf`
- successful rows become `SENT`

Required Cloudflare R2 env:

```env
CLOUDFLARE_R2_ACCOUNT_ID=
CLOUDFLARE_R2_BUCKET=
CLOUDFLARE_R2_ACCESS_KEY_ID=
CLOUDFLARE_R2_SECRET_ACCESS_KEY=
CLOUDFLARE_R2_PUBLIC_BASE_URL=
CLOUDFLARE_R2_PREFIX=summaries
```

For debugging transcription failures, temporarily set:

```env
AUDIO_KEEP_TEMP_ON_FAILURE=true
```

If a row fails, the Sheet `Error` value will include the temp folder path. Test one generated `chunk-*.mp3` directly against the transcription service, then set the value back to `false`.

## Required Sheet Headers

```text
Timestamp
Email Address
Tanggal
Jenis
Modul Training
Nama Trainer
Lokasi Training
Jumlah Peserta
Rekaman Suara Training (WAJIB MP3)
Materi Training
Session ID
Status
Result
Error
```

## Test

```bash
npm test
```
