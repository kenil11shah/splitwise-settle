// Public Google Play reviews (newest first), read through the same public endpoint the Play Store web page uses.
// No login. Reviewer names, photos and review IDs are not kept.
const URL_ = 'https://play.google.com/_/PlayStoreUi/data/batchexecute?rpcids=UsvDTd&hl=en_IN&gl=IN';

async function page(pkg, token) {
  const inner = `[null,null,[2,2,[200,null,${token ? JSON.stringify(token) : 'null'}],null,[]],[${JSON.stringify(pkg)},7]]`;
  const body = 'f.req=' + encodeURIComponent(JSON.stringify([[['UsvDTd', inner, null, 'generic']]]));
  const res = await fetch(URL_, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Play Store HTTP ${res.status}`);
  const text = await res.text();
  const outer = JSON.parse(text.replace(/^\)\]\}'\n/, ''));
  const data = JSON.parse(outer[0][2]);
  let next = null;
  try { next = data[1][1] || null; } catch { /* last page */ }
  const reviews = (data[0] || []).map(x => ({
    date: new Date((x[5]?.[0] || 0) * 1000).toISOString().slice(0, 10),
    rating: x[2],
    text: String(x[4] || '').replace(/\s+/g, ' ').trim(),
    votes: x[6] || 0,
  }));
  return { reviews, next };
}

/** Up to maxPages x 200 newest reviews for one app. */
export async function playReviews(pkg, { maxPages = 5, since = '' } = {}) {
  const out = [];
  let token = null;
  for (let i = 0; i < maxPages; i++) {
    const p = await page(pkg, token);
    out.push(...p.reviews);
    token = p.next;
    if (!token || (since && p.reviews.length && p.reviews.at(-1).date < since)) break;
  }
  return out.filter(r => !since || r.date >= since);
}
