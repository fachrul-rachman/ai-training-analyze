const assert = require('node:assert/strict');
const test = require('node:test');
const { uploadPdfToR2 } = require('../src/storage/r2');

test('uploads PDF to Cloudflare R2 and returns public URL', async () => {
  const calls = [];
  const result = await uploadPdfToR2({
    accountId: 'account-id',
    bucketName: 'review-bucket',
    accessKeyId: 'access-key',
    secretAccessKey: 'secret-key',
    publicBaseUrl: 'https://cdn.example.com/reviews',
    key: 'summaries/TRAINING-1-summary.pdf',
    pdfBuffer: Buffer.from('%PDF-test'),
    now: new Date('2026-06-24T08:00:00.000Z'),
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return { ok: true, status: 200, text: async () => '' };
    }
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://account-id.r2.cloudflarestorage.com/review-bucket/summaries/TRAINING-1-summary.pdf');
  assert.equal(calls[0].options.method, 'PUT');
  assert.equal(calls[0].options.headers['content-type'], 'application/pdf');
  assert.equal(calls[0].options.headers['x-amz-date'], '20260624T080000Z');
  assert.match(
    calls[0].options.headers.authorization,
    /^AWS4-HMAC-SHA256 Credential=access-key\/20260624\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=/
  );
  assert.equal(result.objectKey, 'summaries/TRAINING-1-summary.pdf');
  assert.equal(result.publicUrl, 'https://cdn.example.com/reviews/summaries/TRAINING-1-summary.pdf');
});

test('fails clearly when Cloudflare R2 rejects upload', async () => {
  await assert.rejects(
    () => uploadPdfToR2({
      accountId: 'account-id',
      bucketName: 'review-bucket',
      accessKeyId: 'access-key',
      secretAccessKey: 'secret-key',
      publicBaseUrl: 'https://cdn.example.com/reviews',
      key: 'summary.pdf',
      pdfBuffer: Buffer.from('%PDF-test'),
      fetchImpl: async () => ({
        ok: false,
        status: 403,
        text: async () => 'forbidden'
      })
    }),
    /Cloudflare R2 upload failed with HTTP 403: forbidden/
  );
});
