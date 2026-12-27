// Discovery engine API.
//   GET  /api/engine                      status + list of sources
//   GET  /api/engine?snapshot=1           the saved full run (coded posts + findings)
//   POST {action:"collect", source}       pull one public source and pre-filter it
//   POST {action:"code", posts:[...]}     code up to 25 posts with Gemini (structured output, validated)
//   POST {action:"analyze", posts, rows}  turn coded posts into opportunity areas
import { SOURCES, collect } from '../lib/corpus.js';
import { codePosts } from '../lib/coder.js';
import { analyze } from '../lib/analyze.js';
import { SNAPSHOT } from '../lib/bundled.js';

async function body(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  let raw = typeof req.body === 'string' ? req.body : Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  if (!raw) for await (const c of req) raw += c;
  return raw ? JSON.parse(raw) : {};
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  try {
    if (req.method === 'GET') {
      const url = new URL(req.url, 'http://x');
      if (url.searchParams.get('snapshot')) return res.status(200).json(SNAPSHOT || { error: 'no snapshot yet' });
      return res.status(200).json({
        sources: Object.fromEntries(Object.entries(SOURCES).map(([k, v]) => [k, v.label])),
        snapshot: SNAPSHOT ? SNAPSHOT.meta : null,
        gemini_key_set: Boolean(process.env.GEMINI_API_KEY),
      });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use GET or POST' });
    const b = await body(req);
    if (b.action === 'collect') {
      const out = await collect(b.source, { since: b.since || '2024-01-01', limitPages: b.limitPages });
      return res.status(200).json(out);
    }
    if (b.action === 'code') {
      const posts = (b.posts || []).slice(0, 25).map(p => ({ id: String(p.id), source: p.source || 'pasted', rating: p.rating ?? null, text: String(p.text || '').slice(0, 2000) }));
      if (!posts.length) return res.status(400).json({ error: 'posts required' });
      return res.status(200).json(await codePosts(posts, { useLLM: b.useLLM !== false }));
    }
    if (b.action === 'analyze') {
      return res.status(200).json(analyze(b.posts || [], b.rows || []));
    }
    return res.status(400).json({ error: 'unknown action' });
  } catch (e) {
    return res.status(500).json({ error: String(e.message || e).slice(0, 300) });
  }
}
