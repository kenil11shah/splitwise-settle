// Public YouTube comments through the same public endpoint youtube.com uses. No login, no API key.
// Commenter names and channel handles are not kept; @mentions inside text are masked.
const CTX = { client: { clientName: 'WEB', clientVersion: '2.20251201.01.00', hl: 'en', gl: 'IN' } };

async function post(body) {
  const res = await fetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ context: CTX, ...body }), signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`YouTube HTTP ${res.status}`);
  return res.json();
}

function tokensIn(obj) {
  const out = [];
  JSON.stringify(obj, (k, v) => { if (k === 'continuationCommand' && v?.token) out.push(v.token); return v; });
  return out;
}

/** Top-level comments for one video (about 20 per page). */
export async function youtubeComments(videoId, { maxPages = 6 } = {}) {
  const first = await post({ videoId });
  let section = null;
  JSON.stringify(first, (k, v) => { if (k === 'itemSectionRenderer' && v?.sectionIdentifier === 'comment-item-section') section = v; return v; });
  let token = section ? tokensIn(section)[0] : null;
  const out = [];
  for (let i = 0; token && i < maxPages; i++) {
    const r = await post({ continuation: token });
    for (const m of r.frameworkUpdates?.entityBatchUpdate?.mutations || []) {
      const p = m.payload?.commentEntityPayload;
      if (!p || (p.properties?.replyLevel || 0) > 0) continue;
      out.push({
        when: p.properties?.publishedTime || '',
        text: String(p.properties?.content?.content || '').replace(/@[\w.-]+/g, '@user').replace(/\s+/g, ' ').trim(),
        votes: Number(String(p.toolbar?.likeCountNotliked || '0').replace(/[^\d]/g, '')) || 0,
      });
    }
    const next = [];
    JSON.stringify(r.onResponseReceivedEndpoints || [], (k, v) => { if (k === 'continuationItemRenderer' && !JSON.stringify(v).includes('Reply')) { const t = tokensIn(v); if (t.length) next.push(t[0]); } return v; });
    token = next.at(-1) || null;
  }
  return out;
}
