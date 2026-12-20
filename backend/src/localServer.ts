import { createServer } from 'node:http';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { handler as dashboardHandler } from './handlers/dashboardApi.js';
import { MAX_REQUEST_BODY_BYTES } from './services/security.js';

// Load workspace-level .env.local then .env without overriding shell variables.
dotenv.config({ path: resolve(process.cwd(), '..', '.env.local') });
dotenv.config({ path: resolve(process.cwd(), '..', '.env') });
dotenv.config({ path: resolve(process.cwd(), '.env.local') });

const PORT = Number(process.env.PORT || 4000);

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  let exceededLimit = false;

  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    totalBytes += buf.length;
    if (totalBytes > MAX_REQUEST_BODY_BYTES) {
      exceededLimit = true;
      break;
    }
    chunks.push(buf);
  }

  if (exceededLimit) {
    res.writeHead(413, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        error: `Request body exceeds the ${MAX_REQUEST_BODY_BYTES / 1024} KB size limit.`,
      }),
    );
    return;
  }

  const body = chunks.length > 0 ? Buffer.concat(chunks).toString('utf8') : undefined;

  const queryStringParameters: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    queryStringParameters[key] = value;
  });

  const headers: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(req.headers)) {
    headers[k] = Array.isArray(v) ? v.join(',') : v;
  }

  const lambdaResponse = await dashboardHandler({
    rawPath: url.pathname,
    headers,
    requestContext: {
      http: {
        method: req.method ?? 'GET',
        path: url.pathname,
        sourceIp: req.socket.remoteAddress ?? '127.0.0.1',
      },
    },
    queryStringParameters,
    body,
  });

  res.writeHead(lambdaResponse.statusCode, lambdaResponse.headers);
  res.end(lambdaResponse.body);
});

server.listen(PORT, () => {
  console.log(`Clear Air Window API listening on http://localhost:${PORT}`);
});
