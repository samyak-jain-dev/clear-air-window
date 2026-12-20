import { createServer } from 'node:http';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { handler as dashboardHandler } from './handlers/dashboardApi.js';

// Load workspace-level .env.local then .env without overriding shell variables.
dotenv.config({ path: resolve(process.cwd(), '..', '.env.local') });
dotenv.config({ path: resolve(process.cwd(), '..', '.env') });
dotenv.config({ path: resolve(process.cwd(), '.env.local') });

const PORT = Number(process.env.PORT || 4000);

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const body = chunks.length > 0 ? Buffer.concat(chunks).toString('utf8') : undefined;

  const queryStringParameters: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    queryStringParameters[key] = value;
  });

  const lambdaResponse = await dashboardHandler({
    rawPath: url.pathname,
    requestContext: {
      http: {
        method: req.method ?? 'GET',
        path: url.pathname,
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
