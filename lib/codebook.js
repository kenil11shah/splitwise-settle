// The codebook: every post is coded on the same fields, so posts can be counted and compared.
// Built from reading a first batch of posts by hand, then fixed before the full run.

export const FIELDS = {
  relevant: 'Is the post about sharing an expense and settling it (not only about price, ads or bugs unrelated to settling)?',
  group_type: ['trip', 'flatmates', 'couple', 'colleagues', 'family', 'friends_general', 'unknown'],
  stage: ['adding', 'waiting', 'asking', 'paying', 'recording', 'checking_balance', 'after_settling', 'none'],
  speed: ['settles_fast', 'stays_open', 'unknown'],
  blocker: [
    'awkward_to_ask',          // people avoid bringing up money with friends
    'forgot_low_priority',     // no one thinks about it, small amount, out of sight
    'doubt_about_balance',     // the number looks wrong, simplify debts confuses, phones show different totals
    'paid_but_not_recorded',   // money moved by UPI/cash but nobody marked it settled in the app
    'partial_or_item_settle',  // wants to pay part, or one item, and the app only takes the whole balance
    'waiting_for_batch',       // group waits for the trip/month to end to settle everything at once
    'cannot_pay_now',          // the person is short of money
    'cross_group_or_currency', // balances spread across groups or currencies
    'not_on_app',              // someone in the group does not use the app
    'logging_limits',          // free plan limits stop the group from logging, so balances are incomplete
    'payment_rail_issue',      // in-app payment slow, failed, held
    'none',
  ],
  channel: ['in_app', 'upi_direct', 'cash', 'bank_or_card', 'netted_over_time', 'unknown'],
  role: ['paid_first', 'owes', 'tracker_organiser', 'both', 'unknown'],
  trust: ['trusts_numbers', 'doubts_math', 'doubts_payment_status', 'doubts_entries', 'not_mentioned'],
};

export const BLOCKER_LABELS = {
  awkward_to_ask: 'People feel awkward asking for their money',
  forgot_low_priority: 'People forget, or settling is not a priority',
  doubt_about_balance: 'People do not trust the balance the app shows',
  paid_but_not_recorded: 'People paid outside the app but never recorded it',
  partial_or_item_settle: 'People paid part of the amount or one item, and the app cannot record it',
  waiting_for_batch: 'People wait to settle everything at the end',
  cannot_pay_now: 'The person cannot pay right now',
  cross_group_or_currency: 'Balances are spread across groups or currencies',
  not_on_app: 'Someone in the group is not on the app',
  logging_limits: 'The free plan limits how many expenses can be added',
  payment_rail_issue: 'Payments inside the app are slow or fail',
  none: 'No blocker',
};

export const SYSTEM_PROMPT = `You code public posts about splitting shared expenses (Splitwise and similar apps, and money owed between friends, flatmates, couples, colleagues and family).
For each post, fill every field using only what the post says. Do not guess beyond the text.

Fields:
- relevant: true only if the post talks about sharing an expense, owing, paying back or settling. A post that only complains about price, ads or limits without touching settling is false.
- group_type: ${FIELDS.group_type.join(' | ')}. "trip" for travel, "flatmates" for roommates/PG/rent/household, "friends_general" for outings with friends.
- stage: where in the journey the post is mostly about: ${FIELDS.stage.join(' | ')}.
- speed: "settles_fast" if the post says balances get cleared quickly, "stays_open" if they stay open, pile up or never get paid, else "unknown".
- blocker: the main reason a balance stays open or settling is hard: ${FIELDS.blocker.join(' | ')}. Use "none" if no blocker is described.
- channel: how money actually moves: ${FIELDS.channel.join(' | ')}.
- role: the writer's own role: ${FIELDS.role.join(' | ')}.
- trust: ${FIELDS.trust.join(' | ')}.
- unmet_need: what the writer wants, in at most 12 plain words. Empty if none.
- quote: copy 5 to 25 words EXACTLY from the post that best shows the blocker or need. Copy, never rewrite.
- india: true if the post shows India context (rupees, UPI, GPay, PhonePe, Paytm, Hindi or Hinglish words, Indian city).
- confidence: 0 to 1, how sure you are about blocker and group_type.

Posts can be messy, in Hinglish or Hindi, sarcastic or very short. If a field is not clear, use "unknown" or "none" rather than guessing.
Return one result per post, in the same order, with the post's id.`;

const enumOf = list => ({ type: 'STRING', enum: list });

export const RESPONSE_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      id: { type: 'STRING' },
      relevant: { type: 'BOOLEAN' },
      group_type: enumOf(FIELDS.group_type),
      stage: enumOf(FIELDS.stage),
      speed: enumOf(FIELDS.speed),
      blocker: enumOf(FIELDS.blocker),
      channel: enumOf(FIELDS.channel),
      role: enumOf(FIELDS.role),
      trust: enumOf(FIELDS.trust),
      unmet_need: { type: 'STRING' },
      quote: { type: 'STRING' },
      india: { type: 'BOOLEAN' },
      confidence: { type: 'NUMBER' },
    },
    required: ['id', 'relevant', 'group_type', 'stage', 'speed', 'blocker', 'channel', 'role', 'trust', 'unmet_need', 'quote', 'india', 'confidence'],
  },
};

const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Check one coded row against its post. Bad enums or a quote that is not in the post are fixed or flagged. */
export function validateCode(code, post) {
  const issues = [];
  const out = { ...code };
  for (const [field, allowed] of Object.entries(FIELDS)) {
    if (Array.isArray(allowed) && !allowed.includes(out[field])) {
      issues.push(`${field}:${out[field]}`);
      out[field] = allowed.includes('unknown') ? 'unknown' : allowed.includes('none') ? 'none' : allowed.at(-1);
    }
  }
  if (out.quote && !norm(post.text).includes(norm(out.quote))) {
    issues.push('quote_not_in_post');
    out.quote = '';
  }
  out.confidence = Math.max(0, Math.min(1, Number(out.confidence) || 0));
  out.unmet_need = String(out.unmet_need || '').split(/\s+/).slice(0, 14).join(' ');
  return { code: out, issues };
}
