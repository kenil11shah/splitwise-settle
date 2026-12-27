// Keyword coder. Two jobs: (1) a fallback when the LLM is unavailable, (2) a baseline to show what the LLM adds.
const has = (re, t) => re.test(t);

const GROUP = [
  ['trip', /\b(trip|travel\w*|holiday|vacation|goa|manali|road ?trip|tour|hotel|airbnb|ghumne)\b/i],
  ['flatmates', /\b(flat ?mates?|room ?mates?|house ?mates?|rent|pg\b|hostel|household|utilities|electricity|wifi|internet bill|groceries|maid)\b/i],
  ['couple', /\b(partner|girlfriend|boyfriend|wife|husband|spouse|couple|gf|bf)\b/i],
  ['colleagues', /\b(colleague|co-?workers?|office|team lunch|work lunch)\b/i],
  ['family', /\b(family|sibling|brother|sister|parents|mom|dad|bhai|didi|relatives?|rishtedar)\b/i],
  ['friends_general', /\b(friends?|dost|yaar|outing|dinner|party|movie)\b/i],
];

const BLOCKER = [
  ['paid_but_not_recorded', /\b(paid (\w+ ){0,2}(on |via |through |by |in )?(upi|gpay|cash|phonepe|paytm|google pay)|outside (the )?app|forgot to (record|mark)|(not|never) (marked|recorded)|didn.?t (record|mark)|record (a )?payment|mark(ed)?( it)? as (paid|settled))\b/i],
  ['partial_or_item_settle', /\b(partial(ly)?|part settlement|specific expense|individual (items?|expenses?)|settle (an? )?(single|specific|particular)|pay individual expenses)\b/i],
  ['doubt_about_balance', /\b(wrong|incorrect|mismatch|doesn.?t (add|tally)|not tally|confus\w*|different balances?|math makes no sense|simplif\w* (debts? )?(is )?confus|don.?t trust)\b/i],
  ['awkward_to_ask', /\b(awkward\w*|embarrass\w*|chasing|chase|nag\w*|uncomfortable|sharam|hesitat\w*|personally remind|ask(ing)? (for|them for) (money|my money))\b/i],
  ['cannot_pay_now', /\b(broke|no money|can.?t afford|salary|short of (money|cash)|tight)\b/i],
  ['cross_group_or_currency', /\b(currenc\w*|euro|usd|another group|different groups|across groups)\b/i],
  ['not_on_app', /\b(not on (the )?app|doesn.?t use|don.?t use (splitwise|the app)|non-?users?|have an account|download the app|sign ?up)\b/i],
  ['logging_limits', /\b(3 expenses|4 expenses|expenses (a|per) day|daily limit|limit(ed)? (to|of) \d)\b/i],
  ['payment_rail_issue', /\b(pending|held for|takes? (multiple )?days|failed payment|payment fail\w*|stuck|plaid|splitwise pay)\b/i],
  ['waiting_for_batch', /\b(at the end|end of (the )?(trip|month|holiday)|settle (up )?later|once a month|every month)\b/i],
  ['forgot_low_priority', /\b(forget|forgot|forgotten|lazy|never (settle|pay)|months|small amounts?|later)\b/i],
];

const CHANNEL = [
  ['upi_direct', /\b(upi|gpay|google pay|phonepe|paytm|bhim)\b/i],
  ['cash', /\bcash\b/i],
  ['in_app', /\b(splitwise pay|pay (in|within|through) (the )?app|venmo|paypal|zelle)\b/i],
  ['bank_or_card', /\b(bank transfer|neft|imps|cheque|check|card)\b/i],
  ['netted_over_time', /\b(even(s)? out|balance out|running (total|balance|tab)|take turns|next time)\b/i],
];

const SETTLE = /\b(settl\w*|owe[sd]?|owing|pay(ing)? (me |us |them |him |her )?back|paid (me |us |him |her |them )?back|record\w* (a |the )?payments?|mark\w* (as |it as )?(paid|settled)|remind\w*|chas(e|ing)|awkward\w*|upi|gpay|google pay|phonepe|paytm|cash(?! ?grab)|simplif\w* (debts?|balances?)|who owes|debts?|balances?|pending|dues|udhar|udhaar|paise|wapas|return (the )?money|pay (my|their|his|her) share)\b/i;

export function ruleCode(post) {
  const t = post.text;
  const words = t.split(/\s+/).length;
  const pick = (list, dflt) => (list.find(([, re]) => has(re, t)) || [dflt])[0];
  const blocker = pick(BLOCKER, 'none');
  const india = /₹|\brs\.?\s?\d|\brupees?\b|\binr\b|\bupi\b|gpay|phonepe|paytm|india|\b(bhai|yaar|hai|nahi|paise|udhar|udhaar|dost|wapas|kaise)\b|bangalore|bengaluru|mumbai|delhi|pune|hyderabad|chennai|kolkata|[\u0900-\u097F]/i.test(t);
  return {
    id: post.id,
    relevant: words >= 6 && SETTLE.test(t),
    group_type: pick(GROUP, 'unknown'),
    stage: /\bremind|chase|ask/i.test(t) ? 'asking' : /record|mark/i.test(t) ? 'recording' : /settl|pay back|paid/i.test(t) ? 'paying' : /wrong|mismatch|confus|balance/i.test(t) ? 'checking_balance' : 'none',
    speed: /\b(never|months|still (not|haven)|pending|weeks)\b/i.test(t) ? 'stays_open' : /\b(easily settled|settle(d)? (up )?(easily|quickly|instantly)|instantly)\b/i.test(t) ? 'settles_fast' : 'unknown',
    blocker,
    channel: pick(CHANNEL, 'unknown'),
    role: /\b(i paid|i always pay|owes? me|paid for (everyone|everything)|get my money)\b/i.test(t) ? 'paid_first' : /\bi owe\b/i.test(t) ? 'owes' : 'unknown',
    trust: /\b(wrong|incorrect|mismatch|doesn.?t add|not tally|math)\b/i.test(t) ? 'doubts_math' : /\b(pending|did(n.?t)? (receive|get)|not received)\b/i.test(t) ? 'doubts_payment_status' : 'not_mentioned',
    unmet_need: '',
    quote: '',
    india,
    confidence: 0.4,
  };
}

export { SETTLE };
