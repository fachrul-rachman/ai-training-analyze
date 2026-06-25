const crypto = require('crypto');

const R2_REGION = 'auto';
const R2_SERVICE = 's3';

async function uploadPdfToR2({
  accountId,
  bucketName,
  accessKeyId,
  secretAccessKey,
  publicBaseUrl,
  key,
  pdfBuffer,
  now = new Date(),
  fetchImpl = fetch
}) {
  const objectKey = normalizeObjectKey(key);
  const endpoint = buildR2ObjectUrl({ accountId, bucketName, key: objectKey });
  const bodyHash = sha256Hex(pdfBuffer);
  const headers = signR2PutRequest({
    method: 'PUT',
    url: endpoint,
    accessKeyId,
    secretAccessKey,
    bodyHash,
    now
  });

  const response = await fetchImpl(endpoint, {
    method: 'PUT',
    headers: {
      ...headers,
      'content-type': 'application/pdf'
    },
    body: pdfBuffer
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Cloudflare R2 upload failed with HTTP ${response.status}: ${text}`);
  }

  return {
    objectKey,
    publicUrl: joinPublicUrl(publicBaseUrl, objectKey)
  };
}

function signR2PutRequest({ method, url, accessKeyId, secretAccessKey, bodyHash, now }) {
  const target = new URL(url);
  const amzDate = formatAmzDate(now);
  const dateStamp = amzDate.slice(0, 8);
  const canonicalHeaders = [
    'content-type:application/pdf',
    `host:${target.host}`,
    `x-amz-content-sha256:${bodyHash}`,
    `x-amz-date:${amzDate}`
  ].join('\n') + '\n';
  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = [
    method,
    encodePath(target.pathname),
    target.searchParams.toString(),
    canonicalHeaders,
    signedHeaders,
    bodyHash
  ].join('\n');
  const credentialScope = `${dateStamp}/${R2_REGION}/${R2_SERVICE}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join('\n');
  const signingKey = getSignatureKey(secretAccessKey, dateStamp, R2_REGION, R2_SERVICE);
  const signature = hmacHex(signingKey, stringToSign);

  return {
    authorization: [
      'AWS4-HMAC-SHA256',
      `Credential=${accessKeyId}/${credentialScope}`,
      `SignedHeaders=${signedHeaders}`,
      `Signature=${signature}`
    ].join(', ').replace('AWS4-HMAC-SHA256, ', 'AWS4-HMAC-SHA256 '),
    'x-amz-content-sha256': bodyHash,
    'x-amz-date': amzDate
  };
}

function buildR2ObjectUrl({ accountId, bucketName, key }) {
  const account = encodeURIComponent(String(accountId).trim());
  const bucket = encodeURIComponent(String(bucketName).trim());
  return `https://${account}.r2.cloudflarestorage.com/${bucket}/${encodePath(normalizeObjectKey(key))}`;
}

function joinPublicUrl(publicBaseUrl, key) {
  const base = String(publicBaseUrl || '').replace(/\/+$/, '');
  return `${base}/${encodePath(normalizeObjectKey(key))}`;
}

function normalizeObjectKey(key) {
  return String(key || '').replace(/^\/+/, '').replace(/\\/g, '/');
}

function encodePath(pathValue) {
  return String(pathValue)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function formatAmzDate(date) {
  return date.toISOString().replace(/[:-]|\.\d{3}/g, '');
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hmac(key, value) {
  return crypto.createHmac('sha256', key).update(value).digest();
}

function hmacHex(key, value) {
  return crypto.createHmac('sha256', key).update(value).digest('hex');
}

function getSignatureKey(secretAccessKey, dateStamp, regionName, serviceName) {
  const dateKey = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const dateRegionKey = hmac(dateKey, regionName);
  const dateRegionServiceKey = hmac(dateRegionKey, serviceName);
  return hmac(dateRegionServiceKey, 'aws4_request');
}

module.exports = {
  buildR2ObjectUrl,
  joinPublicUrl,
  uploadPdfToR2
};
