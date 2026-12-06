// A throwaway file store for taking the guide's screenshots: it answers the few S3 calls the app
// makes (put, get, head, delete) and keeps the files in memory. Nothing is written to disk and
// nothing here is safe for real files.   node docs/manuals/walkthrough/tools/file-store.mjs
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

const files = new Map();
const multipart = new Map();
const esc = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
// The AWS SDK wraps streamed parts in aws-chunked framing, including checksum trailers.
const decoded = (body, encoding) => {
  if (!encoding?.includes('aws-chunked')) return body;
  const parts = [];
  let at = 0;
  while (at < body.length) {
    const end = body.indexOf('\r\n', at);
    const size = Number.parseInt(body.subarray(at, end).toString().split(';')[0], 16);
    if (!Number.isFinite(size) || end < at) throw new Error('Invalid training upload framing');
    if (!size) break;
    parts.push(body.subarray(end + 2, end + 2 + size));
    at = end + 2 + size + 2;
  }
  return Buffer.concat(parts);
};
const port = Number(process.env.GUIDE_STORE_PORT ?? 4392);
createServer((request, response) => {
  const url = new URL(request.url, 'http://x');
  const key = url.pathname;
  const chunks = [];
  request.on('data', (chunk) => chunks.push(chunk));
  request.on('end', () => {
    const requestBody = decoded(Buffer.concat(chunks), request.headers['content-encoding']);
    const found = files.get(key);
    const uploadId = url.searchParams.get('uploadId');
    const upload = uploadId ? multipart.get(uploadId) : null;
    const bucket = key.split('/')[1];
    const objectKey = key.split('/').slice(2).join('/');
    const xml = (body) => response.writeHead(200, { 'Content-Type': 'application/xml' }).end(body);
    const metadata = Object.fromEntries(Object.entries(request.headers).filter(([name]) => name.startsWith('x-amz-meta-')));
    if (request.method === 'POST' && url.searchParams.has('uploads')) {
      const id = randomUUID();
      multipart.set(id, { parts: new Map(), type: request.headers['content-type'] ?? 'application/octet-stream', metadata });
      xml(`<InitiateMultipartUploadResult><Bucket>${esc(bucket)}</Bucket><Key>${esc(objectKey)}</Key><UploadId>${id}</UploadId></InitiateMultipartUploadResult>`);
    } else if (request.method === 'PUT' && upload) {
      const number = Number(url.searchParams.get('partNumber'));
      upload.parts.set(number, requestBody);
      response.writeHead(200, { ETag: `"guide-${number}"` }).end();
    } else if (request.method === 'POST' && upload) {
      const body = Buffer.concat([...upload.parts.entries()].sort((a, b) => a[0] - b[0]).map((part) => part[1]));
      files.set(key, { body, type: upload.type, metadata: upload.metadata });
      multipart.delete(uploadId);
      xml(`<CompleteMultipartUploadResult><Location>http://127.0.0.1:${port}${esc(key)}</Location><Bucket>${esc(bucket)}</Bucket><Key>${esc(objectKey)}</Key><ETag>"guide"</ETag></CompleteMultipartUploadResult>`);
    } else if (request.method === 'GET' && upload) {
      xml(`<ListPartsResult><Bucket>${esc(bucket)}</Bucket><Key>${esc(objectKey)}</Key><UploadId>${uploadId}</UploadId><IsTruncated>false</IsTruncated>${[...upload.parts.entries()].map(([number, part]) => `<Part><PartNumber>${number}</PartNumber><ETag>"guide-${number}"</ETag><Size>${part.length}</Size></Part>`).join('')}</ListPartsResult>`);
    } else if (request.method === 'DELETE' && upload) {
      multipart.delete(uploadId);
      response.writeHead(204).end();
    } else if (uploadId) {
      response.writeHead(404, { 'Content-Type': 'application/xml' }).end('<Error><Code>NoSuchUpload</Code><Message>Upload not found</Message></Error>');
    } else if (request.method === 'PUT') {
      files.set(key, { body: requestBody, type: request.headers['content-type'] ?? 'application/octet-stream', metadata });
      response.writeHead(200, { ETag: '"guide"' }).end();
    } else if (request.method === 'DELETE') {
      files.delete(key);
      response.writeHead(204).end();
    } else if ((request.method === 'GET' || request.method === 'HEAD') && found) {
      response.writeHead(200, { ...found.metadata, 'Content-Type': found.type, 'Content-Length': found.body.length, ETag: '"guide"' });
      response.end(request.method === 'GET' ? found.body : undefined);
    } else {
      response.writeHead(404, { 'Content-Type': 'application/xml' }).end('<Error><Code>NoSuchKey</Code><Message>Not found</Message></Error>');
    }
    console.log(request.method, key, response.statusCode);
  });
}).listen(port, '127.0.0.1', () => console.log(`Guide file store on http://127.0.0.1:${port}`));
