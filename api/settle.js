// Settle Check API.  POST {group_text, payments_text, me}  ->  structured result card.
// It never moves money, never stores what you paste, and never contacts anyone.
import { settleCheck } from '../lib/settle.js';

async function body(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  let raw = typeof req.body === 'string' ? req.body : Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  if (!raw) for await (const c of req) raw += c;
  return raw ? JSON.parse(raw) : {};
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  if (req.method === 'GET') return res.status(200).json({ ok: true, gemini_key_set: Boolean(process.env.GEMINI_API_KEY) });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  try {
    const b = await body(req);
    const groupText = String(b.group_text || '').slice(0, 12000);
    const paymentsText = String(b.payments_text || '').slice(0, 5000);
    if (groupText.trim().length < 10) return res.status(400).json({ error: 'Paste your group expenses or a Splitwise CSV export first.' });
    const out = await settleCheck({ groupText, paymentsText, me: String(b.me || '').slice(0, 60) }, { useLLM: b.use_llm !== false });
    return res.status(200).json(out);
  } catch (e) {
    return res.status(502).json({ error: String(e.message || e).slice(0, 300) });
  }
}
