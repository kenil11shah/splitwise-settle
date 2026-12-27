// Settle Check, the LLM half: read messy pasted text into structured expenses and payments.
// The model only extracts. Arithmetic, matching and advice wording happen in code (lib/ledger.js).
import { gemini } from './gemini.js';
import { pairBalances, matchOutside, parseSplitwiseCSV, key } from './ledger.js';

export const SETTLE_SYSTEM = `You read what a user pasted about a shared-expense group (Splitwise expense lists, Splitwise CSV exports, WhatsApp notes, UPI or bank SMS, or plain sentences, often in Indian English or Hinglish) and turn it into structured data.

Rules:
1. Extract only what the text says. Never invent an expense, payment, amount, date or person.
2. "me" is the user. Words like I, me, my, maine, mera, mujhe refer to the user. If the user gave their name, use it for "me".
3. Use one spelling per person. If the text uses two spellings or a nickname for the same person, list it in aliases.
4. An expense = someone paid for something shared. Fill paid_by, amount (a number, no symbols), and split_among. If exact shares are stated, fill shares; otherwise leave shares empty (it means an equal split).
5. A recorded payment = a settlement already entered in the app (for example a Splitwise "paid" line). An outside payment = money sent by UPI, GPay, PhonePe, Paytm, bank or cash that the user says happened outside the app.
6. For every item, copy the original line or phrase it came from into source_line, word for word.
7. If something is unclear (who paid, who it is split with, whether a payment already happened), do not guess: put the line and a short question in unclear.
8. Amounts like "1.2k" mean 1200, "1,200" means 1200, "Rs 500" and "₹500" mean 500.`;

const S = { type: 'STRING' }, N = { type: 'NUMBER' };
const arr = items => ({ type: 'ARRAY', items });
const obj = (properties, required) => ({ type: 'OBJECT', properties, required: required || Object.keys(properties) });

export const SETTLE_SCHEMA = obj({
  me: S,
  people: arr(S),
  aliases: arr(obj({ alias: S, name: S })),
  group_type: { type: 'STRING', enum: ['trip', 'flatmates', 'couple', 'colleagues', 'family', 'friends_general', 'unknown'] },
  currency: S,
  expenses: arr(obj({ description: S, date: S, amount: N, paid_by: S, split_among: arr(S), shares: arr(obj({ person: S, amount: N })), source_line: S })),
  recorded_payments: arr(obj({ from: S, to: S, amount: N, date: S, source_line: S })),
  outside_payments: arr(obj({ from: S, to: S, amount: N, date: S, method: S, source_line: S })),
  unclear: arr(obj({ line: S, question: S })),
});

const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Keep only items whose source line really appears in the input; map aliases to one name. */
export function cleanExtraction(x, input) {
  const text = norm(input);
  const alias = Object.fromEntries((x.aliases || []).map(a => [key(a.alias), a.name]));
  const name = n => alias[key(n)] || n;
  const me = x.me || 'me';
  const meKeys = new Set(['me', 'i', 'myself', 'you', key(me)]);
  const person = n => (meKeys.has(key(n)) ? me : name(n));
  const dropped = [];
  const grounded = item => {
    const ok = item.source_line && text.includes(norm(item.source_line).slice(0, 60));
    if (!ok) dropped.push(item.source_line || item.description || JSON.stringify(item).slice(0, 60));
    return ok;
  };
  const expenses = (x.expenses || []).filter(grounded).map(e => ({
    ...e, amount: Number(e.amount) || 0, paid_by: e.paid_by ? person(e.paid_by) : '',
    split_among: (e.split_among || []).map(person),
    shares: (e.shares || []).length ? Object.fromEntries(e.shares.map(s => [person(s.person), Number(s.amount) || 0])) : null,
  }));
  const pay = list => (list || []).filter(grounded).map(p => ({ ...p, from: person(p.from), to: person(p.to), amount: Number(p.amount) || 0 }));
  return { me, people: [...new Set((x.people || []).map(person))], group_type: x.group_type || 'unknown', currency: x.currency || 'INR', expenses, recorded: pay(x.recorded_payments), outside: pay(x.outside_payments), unclear: x.unclear || [], dropped };
}

const money = (n, cur) => `${cur === 'INR' || !cur ? '₹' : cur + ' '}${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** Build the result card from extracted data. Pure code. */
export function buildResult(x, coder) {
  const { balances, checks } = pairBalances({ me: x.me, expenses: x.expenses, recorded: x.recorded });
  const { actions, left } = matchOutside({ me: x.me, balances, outside: x.outside });
  const cur = x.currency;
  const cards = balances.map(b => {
    const l = left.find(z => key(z.person) === key(b.person));
    const net = l ? l.net : b.net;
    const acts = actions.filter(a => key(a.person) === key(b.person));
    let status, next;
    if (Math.abs(net) < 1 && acts.some(a => a.type === 'settles_fully')) { status = 'paid_outside_record_it'; next = `In Splitwise, open your balance with ${b.person}, tap "Settle up" and record a payment of ${money(b.net, cur)}. The money has already been paid, so this only closes the balance.`; }
    else if (Math.abs(net) < 1) { status = 'settled'; next = 'This balance is already settled. There is nothing to do.'; }
    else if (acts.some(a => a.type === 'partial')) {
      status = 'part_paid';
      const parts = acts.filter(a => a.type === 'partial');
      const list = parts.map(a => `${money(a.amount, cur)}${a.covers ? ` (for "${a.covers}")` : ''}`).join(' and ');
      next = `Record ${parts.length > 1 ? `these ${parts.length} payments` : 'this payment'} in Splitwise: ${list}. After that, ${net < 0 ? `you will still owe ${b.person}` : `${b.person} will still owe you`} ${money(net, cur)}.`;
    }
    else if (acts.some(a => a.type === 'overpaid')) { status = 'paid_record_new_direction'; const o = acts.find(a => a.type === 'overpaid'); next = `Record the ${money(o.amount, cur)} payment in Splitwise. After that, ${net > 0 ? `${b.person} will owe you` : `you will owe ${b.person}`} ${money(net, cur)}.`; }
    else if (net < 0) { status = 'you_owe'; next = `You owe ${b.person} ${money(net, cur)}. No payment to ${b.person} was found in what you pasted. Open "How this balance was calculated" to see where the amount comes from.`; }
    else { status = 'owed_to_you'; next = `${b.person} owes you ${money(net, cur)}. No payment from ${b.person} was found in what you pasted. Open "How this balance was calculated" to see where the amount comes from.`; }
    return {
      person: b.person, total_before_outside: b.net, open_now: net, status, next_step: next,
      direction: net < 0 ? 'you_owe' : net > 0 ? 'they_owe' : 'even',
      built_from: b.items.map(i => ({ ...i, effect_text: `${i.effect < 0 ? 'You owe' : 'They owe you'} ${money(i.effect, cur)}` })),
      outside_payments: acts,
    };
  });
  const flags = [...checks, ...x.dropped.map(d => ({ type: 'not_found_in_text', detail: `The AI picked out an item that is not in your text, so it was ignored: "${String(d).slice(0, 80)}"`, severity: 'low' }))];
  const toRecord = cards.filter(c => ['paid_outside_record_it', 'part_paid', 'paid_record_new_direction'].includes(c.status));
  const closes = cards.filter(c => c.status === 'paid_outside_record_it').length;
  const dupes = checks.filter(c => c.type === 'possible_duplicate').length;
  return {
    understood: { me: x.me, people: x.people, group_type: x.group_type, currency: cur, expenses: x.expenses.length, recorded_payments: x.recorded.length, outside_payments: x.outside.length },
    summary: !cards.length ? 'No balances with you were found. Check that your name is spelled the same way as in the text.'
      : (() => {
        const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
        const oweCount = cards.filter(c => c.direction === 'you_owe').length, owedCount = cards.filter(c => c.direction === 'they_owe').length;
        return [`You have ${n(cards.length, 'balance', 'balances')} with other people in this group.`,
          toRecord.length ? `For ${toRecord.length === cards.length ? (toRecord.length === 2 ? 'both' : 'all ' + toRecord.length) : toRecord.length} of them, money has already been paid outside the app, so you only need to record it in Splitwise${closes ? ` (${closes === 1 ? '1 of these will then be fully closed' : closes + ' of these will then be fully closed'})` : ''}.` : 'No payments made outside the app were found.',
          `${toRecord.length ? 'After you record them' : 'Right now'}, you will owe money to ${oweCount ? n(oweCount, 'person', 'people') : 'nobody'}, and ${owedCount ? n(owedCount, 'person', 'people') : 'nobody'} will owe you money.`,
          dupes ? `Before you record anything, check ${n(dupes, 'entry that may have been added', 'entries that may have been added')} twice.` : ''].filter(Boolean).join(' ');
      })(),
    cards, checks: flags, unmatched_payments: actions.filter(a => ['no_match', 'wrong_direction', 'overpaid'].includes(a.type)), questions: x.unclear, coder,
  };
}

/** Full Settle Check run. */
export async function settleCheck({ groupText = '', paymentsText = '', me = '' }, { useLLM = true } = {}) {
  const csv = parseSplitwiseCSV(groupText, me);
  const input = `${groupText}\n${paymentsText}`;
  if (csv && !paymentsText.trim()) {
    return buildResult({ me: me || csv.me, people: csv.people, group_type: 'unknown', currency: 'INR', expenses: csv.expenses, recorded: csv.recorded, outside: [], unclear: [], dropped: [] }, 'csv (no model needed)');
  }
  if (!useLLM || !process.env.GEMINI_API_KEY) {
    if (csv) return buildResult({ me: me || csv.me, people: csv.people, group_type: 'unknown', currency: 'INR', expenses: csv.expenses, recorded: csv.recorded, outside: [], unclear: [{ line: paymentsText.slice(0, 80), question: 'Outside payments need the AI reader, which is off right now.' }], dropped: [] }, 'csv only');
    throw new Error('The AI reader is off. Paste a Splitwise CSV export instead, or try again later.');
  }
  const user = [
    me ? `The user's name in this group: ${me}` : 'The user did not give their name. Use "me".',
    csv ? `GROUP DATA ALREADY PARSED FROM A SPLITWISE CSV (do not extract expenses again, return an empty expenses list):\nPeople: ${csv.people.join(', ')}` : `GROUP TEXT:\n"""${groupText.slice(0, 8000)}"""`,
    paymentsText.trim() ? `PAYMENTS OUTSIDE THE APP (UPI, cash, bank):\n"""${paymentsText.slice(0, 4000)}"""` : 'No outside payments pasted.',
  ].join('\n\n');
  const { model, json } = await gemini({ system: SETTLE_SYSTEM, user, schema: SETTLE_SCHEMA, temperature: 0, maxTokens: 6000 });
  const x = cleanExtraction(json, input);
  if (csv) { x.expenses = csv.expenses; x.recorded = csv.recorded; x.people = [...new Set([...csv.people, ...x.people])]; if (me) x.me = me; }
  return buildResult(x, model);
}
