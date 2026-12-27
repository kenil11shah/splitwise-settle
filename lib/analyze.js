// Turns coded posts into comparable opportunity areas.
import { FIELDS, BLOCKER_LABELS } from './codebook.js';

// Can the product move this blocker without reminders to people who owe, without money incentives
// or gamification, and without changing how payments or UPI work? (judgement, explained in the evidence log)
export const CONTROL = {
  paid_but_not_recorded: { level: 'High', w: 1, why: 'Recording a payment is inside the product and needs no reminder.' },
  doubt_about_balance: { level: 'High', w: 1, why: 'Showing how a balance was built is inside the product.' },
  partial_or_item_settle: { level: 'High', w: 1, why: 'How a settlement can be entered is inside the product.' },
  waiting_for_batch: { level: 'Medium', w: 0.6, why: 'The product can make an end-of-trip settle easier, but the habit is the group\'s.' },
  cross_group_or_currency: { level: 'Medium', w: 0.6, why: 'Netting across groups is product logic, though some is behind the paywall.' },
  not_on_app: { level: 'Medium', w: 0.6, why: 'The product can let one person track for a non-user.' },
  awkward_to_ask: { level: 'Medium', w: 0.6, why: 'Reminders are ruled out. The product can only lower the need to ask, for example by making the ask unnecessary.' },
  forgot_low_priority: { level: 'Low', w: 0.2, why: 'The usual fix is a reminder, which is ruled out.' },
  cannot_pay_now: { level: 'Low', w: 0.2, why: 'Depends on the person\'s cash, not the product.' },
  logging_limits: { level: 'Low', w: 0.2, why: 'A pricing decision, outside a growth feature.' },
  payment_rail_issue: { level: 'Low', w: 0.2, why: 'Changing payments is ruled out.' },
  none: { level: '-', w: 0, why: '' },
};

// Which part of the metric each blocker hits (see the metric tree in the deck).
export const METRIC_NODE = {
  paid_but_not_recorded: 'Step 5: the payment is recorded in the app',
  doubt_about_balance: 'Step 2: everyone agrees on how much is owed',
  partial_or_item_settle: 'Step 5: the payment is recorded in the app',
  waiting_for_batch: 'Step 3: someone decides to settle',
  cross_group_or_currency: 'Step 2: everyone agrees on how much is owed',
  not_on_app: 'Step 3: someone decides to settle',
  awkward_to_ask: 'Step 3: someone decides to settle',
  forgot_low_priority: 'Step 3: someone decides to settle',
  cannot_pay_now: 'Step 4: the payment goes through',
  logging_limits: 'Step 1: the expense is added correctly',
  payment_rail_issue: 'Step 4: the payment goes through',
  none: '',
};

const count = (rows, f) => rows.reduce((m, r) => { m[r[f]] = (m[r[f]] || 0) + 1; return m; }, {});
const pct = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : 0);

export function analyze(posts, rows) {
  const postById = Object.fromEntries(posts.map(p => [p.id, p]));
  const rel = rows.filter(r => r.relevant);
  const withBlocker = rel.filter(r => r.blocker !== 'none');
  const totalVotes = withBlocker.reduce((a, r) => a + (postById[r.id]?.votes || 0) + 1, 0);

  const blockers = FIELDS.blocker.filter(b => b !== 'none').map(b => {
    const rs = withBlocker.filter(r => r.blocker === b);
    const votes = rs.reduce((a, r) => a + (postById[r.id]?.votes || 0) + 1, 0);
    const open = rs.filter(r => r.speed === 'stays_open').length;
    const share = pct(rs.length, withBlocker.length);
    const severity = rs.length ? open / rs.length : 0;
    const c = CONTROL[b];
    const score = Math.round(share * (0.5 + severity) * c.w * 10) / 10;
    const quotes = rs.filter(r => r.quote).sort((a, z) => (postById[z.id]?.votes || 0) - (postById[a.id]?.votes || 0)).slice(0, 3)
      .map(r => ({ id: r.id, quote: r.quote, source: postById[r.id]?.source, group: r.group_type, ref: postById[r.id]?.ref }));
    return {
      id: b, label: BLOCKER_LABELS[b], n: rs.length, share, vote_share: pct(votes, totalVotes),
      stays_open: open, india: rs.filter(r => r.india).length,
      by_group: count(rs, 'group_type'), controllable: c.level, why: c.why, metric_node: METRIC_NODE[b], score, quotes,
      needs: rs.map(r => r.unmet_need).filter(Boolean).slice(0, 6),
    };
  }).sort((a, z) => z.score - a.score || z.n - a.n);

  const groups = FIELDS.group_type.map(g => {
    const rs = rel.filter(r => r.group_type === g);
    const bl = count(rs.filter(r => r.blocker !== 'none'), 'blocker');
    return {
      id: g, n: rs.length, settles_fast: rs.filter(r => r.speed === 'settles_fast').length, stays_open: rs.filter(r => r.speed === 'stays_open').length,
      top_blockers: Object.entries(bl).sort((a, z) => z[1] - a[1]).slice(0, 3).map(([k, v]) => `${BLOCKER_LABELS[k]} (${v})`),
    };
  }).filter(g => g.n);

  // Bias checks: public posts lean negative and quiet settling leaves no trace.
  const ratings = rel.map(r => postById[r.id]?.rating).filter(x => x != null);
  const ratingDist = [1, 2, 3, 4, 5].map(s => ratings.filter(x => x === s).length);
  const bias = {
    relevant_with_rating: ratings.length,
    rating_dist: ratingDist,
    positive_share: pct(ratingDist[3] + ratingDist[4], ratings.length),
    settles_fast: rel.filter(r => r.speed === 'settles_fast').length,
    stays_open: rel.filter(r => r.speed === 'stays_open').length,
    india: rel.filter(r => r.india).length,
  };

  return {
    posts: posts.length,
    relevant: rel.length,
    with_blocker: withBlocker.length,
    by_source: Object.fromEntries(Object.entries(count(posts, 'source')).map(([s, n]) => [s, { posts: n, relevant: rel.filter(r => postById[r.id]?.source === s).length }])),
    blockers, groups,
    channel: count(rel, 'channel'), role: count(rel, 'role'), trust: count(rel, 'trust'), stage: count(rel, 'stage'),
    bias,
  };
}

/** Agreement between hand labels and engine labels on the golden set. */
export function agreement(gold, rows, fields = ['relevant', 'group_type', 'blocker', 'channel', 'speed']) {
  const byId = Object.fromEntries(rows.map(r => [r.id, r]));
  const out = {};
  for (const f of fields) {
    const pairs = gold.filter(g => byId[g.id]).map(g => [g[f], byId[g.id][f]]);
    const agree = pairs.filter(([a, b]) => a === b).length;
    out[f] = { agree, of: pairs.length, rate: pct(agree, pairs.length) };
  }
  const misses = gold.filter(g => byId[g.id] && fields.some(f => g[f] !== byId[g.id][f]))
    .map(g => ({ id: g.id, diffs: fields.filter(f => g[f] !== byId[g.id][f]).map(f => `${f}: human=${g[f]} engine=${byId[g.id][f]}`) }));
  return { fields: out, misses };
}
