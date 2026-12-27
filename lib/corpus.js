// Where the engine reads from, and how raw posts become clean, comparable items.
import { createHash } from 'node:crypto';
import { playReviews } from './sources/playstore.js';
import { youtubeComments } from './sources/youtube.js';
import { SETTLE } from './rules.js';
import { ARTICLES } from './bundled.js';

export const SOURCES = {
  play_splitwise: { label: 'Google Play: Splitwise reviews', kind: 'play', pkg: 'com.Splitwise.SplitwiseMobile', pages: 30, url: 'https://play.google.com/store/apps/details?id=com.Splitwise.SplitwiseMobile' },
  play_splitkaro: { label: 'Google Play: Splitkaro reviews (Indian split app)', kind: 'play', pkg: 'com.bsquare.splitkaro', pages: 8, url: 'https://play.google.com/store/apps/details?id=com.bsquare.splitkaro' },
  play_competitors: { label: 'Google Play: Tricount, Settle Up, Splid reviews that mention Splitwise', kind: 'play_multi', pkgs: ['com.tribab.tricount.android', 'cz.destil.settleup', 'splid.teamturtle.com.splid'], pages: 6, mustMention: /splitwise/i, url: 'https://play.google.com/store/search?q=split%20bills&c=apps' },
  youtube: {
    label: 'YouTube comments on Indian videos about splitting and money owed', kind: 'youtube',
    videos: {
      QRNqcc5BEhk: 'Udhar diya hua paisa wapas kaise laye (Hindi)',
      euQxoM9i4Hw: 'How to recover money lent to friends or relatives',
      WJz_X0Uug1o: 'Dost ne udhaar paise liye (Hindi)',
      jhwRh2z_mr8: 'How to split travel costs with friends: Splitwise',
      SWrJIf7cXYk: 'Splitwise app kaise use kare (Hindi)',
      s4q1JMtjTNQ: 'Group shared expense calculator (Indzara)',
      q199NnPCChk: 'How to split group expenses',
      G5wuOg1_dXE: 'How to use Splitwise when travelling with others',
      xyIsm_g1_ME: 'Google Pay split payment kaise kare (Hindi)',
      tY1keDrNB2A: 'Splitwise me amount settle up kaise kare (Hindi)',
      uDDmrvGQrKc: 'How to use Splitwise, full tutorial in Hindi',
      TfLNw0tlxsU: 'What to do when friends borrow money and do not pay back',
    },
    pages: 8,
  },
  articles: { label: 'Blogs, articles and forum threads (summarised, linked)', kind: 'articles' },
};

export function maskPII(text) {
  return String(text || '')
    .replace(/https?:\/\/\S+/gi, '[link]')
    .replace(/\b[\w.-]+@(ok\w+|ybl|paytm|upi|ibl|axl|apl|icici|sbi|hdfcbank)\b/gi, '[upi-id]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]')
    .replace(/@[\w.-]{2,}/g, '@user')
    .replace(/(\+?91[\s-]?)?\b[6-9]\d{9}\b/g, '[phone]')
    .replace(/\b\d{9,18}\b/g, '[number]');
}

const idOf = (source, text, date) => createHash('sha1').update(`${source}|${date}|${text}`).digest('hex').slice(0, 10);

function clean(source, raw) {
  const text = maskPII(raw.text);
  return { id: idOf(source, text, raw.date || raw.when || ''), source, date: raw.date || '', when: raw.when || '', rating: raw.rating ?? null, votes: raw.votes || 0, text, ref: raw.ref || '' };
}

/** Pull one source. Returns every post, plus the ones that pass the settling pre-filter. */
export async function collect(sourceId, { since = '2024-01-01', limitPages } = {}) {
  const s = SOURCES[sourceId];
  if (!s) throw new Error(`unknown source ${sourceId}`);
  let raw = [];
  if (s.kind === 'play') {
    raw = (await playReviews(s.pkg, { maxPages: limitPages || s.pages, since })).map(r => ({ ...r, ref: s.url }));
  } else if (s.kind === 'play_multi') {
    for (const pkg of s.pkgs) {
      const rs = await playReviews(pkg, { maxPages: limitPages || s.pages, since });
      raw.push(...rs.filter(r => s.mustMention.test(r.text)).map(r => ({ ...r, ref: `https://play.google.com/store/apps/details?id=${pkg}` })));
    }
  } else if (s.kind === 'youtube') {
    const ids = Object.keys(s.videos);
    const results = await Promise.allSettled(ids.map(v => youtubeComments(v, { maxPages: limitPages || s.pages })));
    results.forEach((r, i) => { if (r.status === 'fulfilled') raw.push(...r.value.map(c => ({ ...c, ref: `https://www.youtube.com/watch?v=${ids[i]}` }))); });
  } else if (s.kind === 'articles') {
    raw = ARTICLES.map(a => ({ text: a.summary, date: a.date, ref: a.url, votes: 0 }));
  }
  const all = raw.filter(r => r.text).map(r => clean(sourceId, r));
  const seen = new Set();
  const unique = all.filter(p => !seen.has(p.text) && seen.add(p.text));
  const kept = s.kind === 'articles' ? unique : unique.filter(p => p.text.split(/\s+/).length >= 6 && SETTLE.test(p.text));
  return { source: sourceId, label: s.label, total: unique.length, kept };
}
