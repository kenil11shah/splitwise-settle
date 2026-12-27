// Calls Google Gemini (free tier) with a JSON schema. Tries a light model first, then a stronger one.
const MODELS = ['gemini-flash-lite-latest', 'gemini-flash-latest'];

export async function gemini({ system, user, schema, temperature = 0.1, maxTokens = 8000, timeoutMs = 25000 }) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('no_api_key');
  const list = process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL, ...MODELS] : MODELS;
  const errors = [];
  for (const model of list) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { temperature, maxOutputTokens: maxTokens, responseMimeType: 'application/json', responseSchema: schema },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        let detail = '';
        try { detail = (await res.json())?.error?.message || ''; } catch { /* ignore */ }
        throw new Error(`HTTP ${res.status} ${detail.slice(0, 160)}`);
      }
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
      return { model, json: JSON.parse(text) };
    } catch (e) {
      errors.push(`${model}: ${e.name === 'TimeoutError' ? 'timeout' : e.message}`);
      if (/HTTP (429|503)/.test(e.message)) await new Promise(r => setTimeout(r, 800));
    }
  }
  throw new Error(errors.join(' | '));
}
