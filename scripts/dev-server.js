// Local development server: npm run dev (node scripts/dev-server.js)  ->  http://localhost:3000
// Serves /public and the same /api handlers that run on Vercel.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import engine from '../api/engine.js';
const routes = { '/api/engine': engine };
try { routes['/api/settle'] = (await import('../api/settle.js')).default; } catch { /* MVP not built yet */ }

// Optional: load GEMINI_API_KEY from a local .env file (never committed).
try {
  const env = await readFile(new URL('../.env', import.meta.url), 'utf8');
  for (const line of env.split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { /* no .env file: rule-based coding */ }

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const PORT = process.env.PORT || 3000;

http.createServer(async (req, res) => {
  const route = Object.keys(routes).find(r => req.url.startsWith(r));
  if (route) {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    req.body = raw;
    res.status = code => { res.statusCode = code; return res; };
    res.json = obj => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(obj)); };
    return routes[route](req, res);
  }
  const path = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  let file = join(PUBLIC, path.endsWith('/') ? 'index.html' : path);
  if (!extname(file)) file += '.html';
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404); res.end('Not found');
  }
}).listen(PORT, () => console.log(`Running on http://localhost:${PORT} (Gemini: ${process.env.GEMINI_API_KEY ? "on" : "off, rule-based wording"})`));
