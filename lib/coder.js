// Codes a batch of posts with Gemini (structured output), validates every row, falls back to rules per post.
import { SYSTEM_PROMPT, RESPONSE_SCHEMA, validateCode } from './codebook.js';
import { ruleCode } from './rules.js';
import { gemini } from './gemini.js';

const MAX_CHARS = 700; // long posts are cut so one batch stays small (context engineering)

export function batchPrompt(posts) {
  return posts.map(p => `id=${p.id} | source=${p.source} | rating=${p.rating ?? 'n/a'}\n"""${p.text.slice(0, MAX_CHARS)}"""`).join('\n\n');
}

export async function codePosts(posts, { useLLM = true } = {}) {
  const rules = Object.fromEntries(posts.map(p => [p.id, ruleCode(p)]));
  if (!useLLM || !process.env.GEMINI_API_KEY) {
    return { coder: 'rules', rows: posts.map(p => ({ ...rules[p.id], coder: 'rules' })), issues: [] };
  }
  try {
    const { model, json } = await gemini({ system: SYSTEM_PROMPT, user: batchPrompt(posts), schema: RESPONSE_SCHEMA });
    const byId = Object.fromEntries((Array.isArray(json) ? json : []).map(r => [String(r.id), r]));
    const issues = [];
    const rows = posts.map(p => {
      const raw = byId[p.id];
      if (!raw) { issues.push({ id: p.id, issue: 'missing_from_model' }); return { ...rules[p.id], coder: 'rules (model skipped it)' }; }
      const { code, issues: iss } = validateCode({ ...raw, id: p.id }, p);
      if (iss.length) issues.push({ id: p.id, issue: iss.join(',') });
      return { ...code, coder: model };
    });
    return { coder: model, rows, issues };
  } catch (e) {
    return { coder: `rules (model unavailable: ${String(e.message).slice(0, 120)})`, rows: posts.map(p => ({ ...rules[p.id], coder: 'rules' })), issues: [] };
  }
}
