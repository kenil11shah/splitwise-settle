// Settle Check, the deterministic half: all arithmetic happens here, never in the LLM.
// Input: expenses, recorded settlements and outside payments (already extracted).
// Output: who owes whom (pairwise, from "me"'s point of view), what each balance is built from,
// data checks, and which outside payments look like they settle a balance.

const r2 = n => Math.round(n * 100) / 100;
export const key = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Shares of one expense: explicit shares if given and they add up, else equal split. */
export function sharesOf(e) {
  const among = (e.split_among && e.split_among.length ? e.split_among : []).map(key);
  if (e.shares && Object.keys(e.shares).length) {
    const s = Object.fromEntries(Object.entries(e.shares).map(([k, v]) => [key(k), Number(v) || 0]));
    const sum = Object.values(s).reduce((a, b) => a + b, 0);
    if (Math.abs(sum - e.amount) <= Math.max(1, e.amount * 0.01)) return { shares: s, note: null };
    return { shares: Object.fromEntries(among.map(p => [p, e.amount / among.length])), note: `shares add up to ${r2(sum)}, not ${e.amount}; used an equal split` };
  }
  if (!among.length) return { shares: {}, note: 'no one listed to split with' };
  return { shares: Object.fromEntries(among.map(p => [p, e.amount / among.length])), note: null };
}

/**
 * Pairwise balances between "me" and each other person.
 * positive = they owe me, negative = I owe them.
 */
export function pairBalances({ me, expenses = [], recorded = [] }) {
  const M = key(me);
  const pairs = {};
  const display = {};
  const remember = n => { if (n && !display[key(n)]) display[key(n)] = String(n).trim(); };
  for (const e of expenses) { remember(e.paid_by); (e.split_among || []).forEach(remember); Object.keys(e.shares || {}).forEach(remember); }
  for (const p of recorded) { remember(p.from); remember(p.to); }
  const add = (other, amt, item) => {
    const k = key(other);
    if (!k || k === M) return;
    pairs[k] ||= { person: display[k] || other, net: 0, items: [] };
    pairs[k].net += amt;
    pairs[k].items.push(item);
  };
  const checks = [];
  const seen = {};
  for (const e of expenses) {
    const amount = Number(e.amount) || 0;
    if (!amount) { checks.push({ type: 'missing_amount', detail: `"${e.description}" has no amount, so it was left out.`, severity: 'high' }); continue; }
    if (!e.paid_by) { checks.push({ type: 'missing_payer', detail: `"${e.description}" (₹${Number(amount).toLocaleString('en-IN')}) does not say who paid, so it was left out.`, severity: 'high' }); continue; }
    const sig = `${key(e.description)}|${amount}|${e.date || ''}`;
    if (seen[sig]) checks.push({ type: 'possible_duplicate', detail: `"${e.description}" for ₹${Number(amount).toLocaleString('en-IN')}${e.date ? ` (${e.date})` : ''} appears twice. If it was added twice by mistake, delete one copy in Splitwise before you record anything.`, severity: 'medium' });
    seen[sig] = true;
    const { shares, note } = sharesOf({ ...e, amount });
    if (note) checks.push({ type: 'split_problem', detail: `"${e.description}": ${note}`, severity: 'medium' });
    const payer = key(e.paid_by);
    if (payer === M) {
      for (const [p, s] of Object.entries(shares)) if (p !== M) add(p, s, { what: e.description, date: e.date || '', effect: r2(s), why: `You paid ₹${Number(amount).toLocaleString('en-IN')}. Their share is ₹${r2(s).toLocaleString('en-IN')}.` });
    } else if (shares[M] != null) {
      add(e.paid_by, -shares[M], { what: e.description, date: e.date || '', effect: r2(-shares[M]), why: `${e.paid_by} paid ₹${Number(amount).toLocaleString('en-IN')}. Your share is ₹${r2(shares[M]).toLocaleString('en-IN')}.` });
    }
  }
  for (const p of recorded) {
    const amt = Number(p.amount) || 0;
    if (key(p.from) === M) add(p.to, amt, { what: 'Payment already recorded', date: p.date || '', effect: r2(amt), why: `You already recorded paying ${p.to} ₹${amt.toLocaleString('en-IN')}.` });
    else if (key(p.to) === M) add(p.from, -amt, { what: 'Payment already recorded', date: p.date || '', effect: r2(-amt), why: `${p.from} already recorded paying you ₹${amt.toLocaleString('en-IN')}.` });
  }
  const list = Object.values(pairs).map(x => ({ ...x, net: Math.abs(x.net) < 0.005 ? 0 : r2(x.net) })).filter(x => Math.abs(x.net) >= 0.5 || x.items.length);
  return { balances: list.sort((a, b) => Math.abs(b.net) - Math.abs(a.net)), checks };
}

/** Match payments made outside the app (UPI, cash) to open balances. */
export function matchOutside({ me, balances, outside = [] }) {
  const M = key(me);
  const remaining = Object.fromEntries(balances.map(b => [key(b.person), b.net]));
  const actions = [];
  for (const p of outside) {
    const amt = Number(p.amount) || 0;
    const iPaid = key(p.from) === M;
    const other = iPaid ? p.to : p.from;
    const k = key(other);
    if (!k || !(k in remaining) || !amt) {
      actions.push({ type: 'no_match', person: other || '?', amount: amt, date: p.date || '', detail: `This payment of ₹${amt.toLocaleString('en-IN')} does not match any balance you have with ${other || 'this person'}. Check the name and the amount before you record it.` });
      continue;
    }
    const before = remaining[k];
    const owedDirection = iPaid ? before < 0 : before > 0; // payment goes the way the debt points
    if (!owedDirection) {
      actions.push({ type: 'wrong_direction', person: other, amount: amt, date: p.date || '', detail: `This payment of ₹${amt.toLocaleString('en-IN')} goes the opposite way to your balance with ${other}. Check it before you record it.` });
      continue;
    }
    const open = Math.abs(before);
    const after = r2(open - amt);
    // Which expense was this payment probably for? (same person, same amount as one share)
    const bal = balances.find(x => key(x.person) === k);
    const hit = bal?.items.find(i => Math.abs(Math.abs(i.effect) - amt) <= 1 && (iPaid ? i.effect < 0 : i.effect > 0) && i.what !== 'Payment already recorded');
    const rs = n => '₹' + Math.abs(r2(n)).toLocaleString('en-IN');
    const covers = hit ? ` This matches ${iPaid ? 'your' : 'their'} share of "${hit.what}".` : '';
    remaining[k] = iPaid ? -after : after;
    const who = iPaid ? `You paid ${other}` : `${other} paid you`;
    const nowOwes = n => iPaid ? `${other} now owes you ${rs(n)}` : `you now owe ${other} ${rs(n)}`;
    if (Math.abs(after) < 1) actions.push({ type: 'settles_fully', person: other, amount: amt, date: p.date || '', detail: `${who} ${rs(amt)}, which is the full amount ${iPaid ? 'you owed' : 'they owed you'}.`, covers: hit?.what || null });
    else if (after > 0) actions.push({ type: 'partial', person: other, amount: amt, date: p.date || '', remaining: after, detail: `${who} ${rs(amt)} out of the ${rs(open)} ${iPaid ? 'you owed' : 'they owed you'}.${covers}`, covers: hit?.what || null });
    else actions.push({ type: 'overpaid', person: other, amount: amt, date: p.date || '', remaining: after, detail: `${who} ${rs(amt)}, but the total ${iPaid ? 'you owed' : 'they owed you'} was only ${rs(open)}. So ${nowOwes(-after)}. This usually happens when someone pays for one whole expense instead of the total they owe.` });
  }
  const left = Object.entries(remaining).map(([k, v]) => ({ person: balances.find(b => key(b.person) === k).person, net: Math.abs(v) < 0.005 ? 0 : r2(v) }));
  return { actions, left };
}

/** Parse a Splitwise CSV export (Date,Description,Category,Cost,Currency,<people...>). */
export function parseSplitwiseCSV(text, me) {
  const lines = String(text || '').trim().split(/\r?\n/).filter(Boolean);
  if (!lines.length || !/^date,description,category,cost,currency/i.test(lines[0].replace(/"/g, ''))) return null;
  const split = l => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map(s => s.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'));
  const head = split(lines[0]);
  const people = head.slice(5).filter(Boolean);
  const expenses = [], recorded = [];
  for (const l of lines.slice(1)) {
    const c = split(l);
    if (!c[0] || /total balance/i.test(c[1] || '')) continue;
    const cost = Number(c[3]) || 0;
    const nets = Object.fromEntries(people.map((p, i) => [p, Number(c[5 + i]) || 0]));
    const payer = Object.entries(nets).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (/payment/i.test(c[2] || '')) {
      const to = Object.entries(nets).sort((a, b) => a[1] - b[1])[0]?.[0];
      recorded.push({ from: payer, to, amount: cost, date: c[0] });
      continue;
    }
    // share of person p = (amount they paid) - net. Only the payer paid, so share = (p === payer ? cost : 0) - net.
    const shares = Object.fromEntries(people.map(p => [p, r2((p === payer ? cost : 0) - nets[p])]).filter(([, s]) => Math.abs(s) > 0.001));
    expenses.push({ description: c[1], date: c[0], amount: cost, currency: c[4], paid_by: payer, split_among: Object.keys(shares), shares });
  }
  return { people, me: me || people[0], expenses, recorded };
}
