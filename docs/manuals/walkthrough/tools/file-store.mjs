// A throwaway file store for taking the guide's screenshots: it answers the few S3 calls the app
// makes (put, get, head, delete) and keeps the files in memory. Nothing is written to disk and
// nothing here is safe for real files.   node docs/manuals/walkthrough/tools/file-store.mjs
import { createServer } from 'node:http';

const files = new Map();
const port = Number(process.env.GUIDE_STORE_PORT ?? 4392);
createServer((request, response) => {
  const key = new URL(request.url, 'http://x').pathname;
  const chunks = [];
  request.on('data', (chunk) => chunks.push(chunk));
  request.on('end', () => {
    const found = files.get(key);
    if (request.method === 'PUT') {
      files.set(key, { body: Buffer.concat(chunks), type: request.headers['content-type'] ?? 'application/octet-stream' });
      response.writeHead(200, { ETag: '"guide"' }).end();
    } else if (request.method === 'DELETE') {
      files.delete(key);
      response.writeHead(204).end();
    } else if ((request.method === 'GET' || request.method === 'HEAD') && found) {
      response.writeHead(200, { 'Content-Type': found.type, 'Content-Length': found.body.length, ETag: '"guide"' });
      response.end(request.method === 'GET' ? found.body : undefined);
    } else {
      response.writeHead(404, { 'Content-Type': 'application/xml' }).end('<Error><Code>NoSuchKey</Code><Message>Not found</Message></Error>');
    }
    console.log(request.method, key, response.statusCode);
  });
}).listen(port, '127.0.0.1', () => console.log(`Guide file store on http://127.0.0.1:${port}`));
