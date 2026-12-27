// Run: npm test   (no network, no API key needed)
import { maskPII, SOURCES, collect } from '../lib/corpus.js';
import { ruleCode } from '../lib/rules.js';
import { validateCode, FIELDS, RESPONSE_SCHEMA } from '../lib/codebook.js';
import { analyze, agreement, CONTROL } from '../lib/analyze.js';
import { codePosts, batchPrompt } from '../lib/coder.js';
import engine from '../api/engine.js';
import { pairBalances, matchOutside, parseSplitwiseCSV } from '../lib/ledger.js';
import { cleanExtraction, buildResult, settleCheck } from '../lib/settle.js';

let pass = 0, fail = 0;
const t = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log(`FAIL ${name} ${extra}`); } };
const section = s => console.log(`- ${s}`);
delete process.env.GEMINI_API_KEY;

section('Privacy');
{
  const m = maskPII('pay me at rahul.k@okaxis or 9876543210, mail a@b.com, ping @rahul_99 https://x.y');
  t('upi id masked', m.includes('[upi-id]') && !m.includes('okaxis'));
  t('phone masked', m.includes('[phone]'));
  t('email masked', m.includes('[email]'));
  t('handle masked', m.includes('@user') && !m.includes('rahul_99'));
  t('link masked', m.includes('[link]'));
  t('amounts kept', maskPII('owes me ₹1,200 since March').includes('₹1,200'));
}

section('Rule coder');
{
  const r1 = ruleCode({ id: 'a', text: 'Paid my flatmate on GPay last week but forgot to record it, Splitwise still shows I owe rent' });
  t('flatmates', r1.group_type === 'flatmates', r1.group_type);
  t('paid not recorded', r1.blocker === 'paid_but_not_recorded', r1.blocker);
  t('upi channel', r1.channel === 'upi_direct');
  t('india flag', r1.india);
  const r2 = ruleCode({ id: 'b', text: 'On our Goa trip the balances look wrong and the math makes no sense after simplify debts' });
  t('trip', r2.group_type === 'trip');
  t('doubt', r2.blocker === 'doubt_about_balance', r2.blocker);
  const r3 = ruleCode({ id: 'c', text: 'great app love it' });
  t('short post not relevant', r3.relevant === false);
  const r4 = ruleCode({ id: 'd', text: 'It is so awkward to keep chasing my friends for money after every dinner' });
  t('awkward', r4.blocker === 'awkward_to_ask', r4.blocker);
}

section('Codebook checks');
{
  const post = { id: 'x', text: 'I paid him back on UPI but the app still shows I owe 500 rupees' };
  const ok = validateCode({ id: 'x', relevant: true, group_type: 'friends_general', stage: 'recording', speed: 'stays_open', blocker: 'paid_but_not_recorded', channel: 'upi_direct', role: 'owes', trust: 'doubts_payment_status', unmet_need: 'mark UPI payment as settled', quote: 'the app still shows I owe 500 rupees', india: true, confidence: 0.9 }, post);
  t('valid row passes', ok.issues.length === 0, ok.issues.join());
  const bad = validateCode({ id: 'x', relevant: true, group_type: 'hostel', stage: 'paying', speed: 'unknown', blocker: 'laziness', channel: 'upi_direct', role: 'owes', trust: 'not_mentioned', unmet_need: '', quote: 'my friend never pays me', india: true, confidence: 3 }, post);
  t('bad enum fixed', bad.code.group_type === 'unknown' && bad.code.blocker === 'none');
  t('invented quote removed', bad.code.quote === '' && bad.issues.includes('quote_not_in_post'));
  t('confidence clamped', bad.code.confidence === 1);
  t('schema covers fields', Object.keys(FIELDS).every(f => RESPONSE_SCHEMA.items.properties[f]));
  t('prompt trims long posts', batchPrompt([{ id: '1', source: 's', text: 'a'.repeat(5000) }]).length < 900);
}

section('Coder fallback');
{
  const r = await codePosts([{ id: '1', source: 'pasted', text: 'Paid my roommate cash for groceries, never marked it as paid in the app' }]);
  t('rules used without key', r.coder === 'rules' && r.rows[0].blocker === 'paid_but_not_recorded', r.rows[0].blocker);
}

section('Analysis');
{
  const posts = [
    { id: '1', source: 'play_splitwise', rating: 2, votes: 10, text: 'a' },
    { id: '2', source: 'play_splitwise', rating: 1, votes: 0, text: 'b' },
    { id: '3', source: 'youtube', rating: null, votes: 3, text: 'c' },
    { id: '4', source: 'play_splitwise', rating: 5, votes: 0, text: 'd' },
  ];
  const base = { relevant: true, stage: 'paying', channel: 'upi_direct', role: 'owes', trust: 'not_mentioned', unmet_need: '', quote: '', india: false, confidence: 0.8 };
  const rows = [
    { ...base, id: '1', group_type: 'flatmates', speed: 'stays_open', blocker: 'paid_but_not_recorded', quote: 'x' },
    { ...base, id: '2', group_type: 'trip', speed: 'stays_open', blocker: 'forgot_low_priority' },
    { ...base, id: '3', group_type: 'trip', speed: 'unknown', blocker: 'paid_but_not_recorded' },
    { ...base, id: '4', group_type: 'trip', speed: 'settles_fast', blocker: 'none' },
  ];
  const a = analyze(posts, rows);
  t('counts relevant', a.relevant === 4 && a.with_blocker === 3);
  t('ranked by score', a.blockers[0].id === 'paid_but_not_recorded', a.blockers[0].id);
  t('low-control blocker scored down', a.blockers.find(b => b.id === 'forgot_low_priority').score < a.blockers[0].score);
  t('bias panel', a.bias.rating_dist[0] === 1 && a.bias.settles_fast === 1);
  t('every blocker has a control level', FIELDS.blocker.every(b => CONTROL[b]));
  const g = agreement([{ id: '1', relevant: true, group_type: 'flatmates', blocker: 'paid_but_not_recorded', channel: 'upi_direct', speed: 'stays_open' }, { id: '2', relevant: true, group_type: 'trip', blocker: 'awkward_to_ask', channel: 'upi_direct', speed: 'stays_open' }], rows);
  t('agreement', g.fields.blocker.agree === 1 && g.fields.blocker.of === 2 && g.misses.length === 1);
}

section('Sources and API');
{
  t('5 sources', Object.keys(SOURCES).length === 5);
  const art = await collect('articles');
  t('articles load', art.kept.length >= 5 && art.kept.every(p => p.ref.startsWith('https://')));
  const call = (method, body, url = '/api/engine') => new Promise(resolve => {
    const res = { statusCode: 0, headers: {}, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(o) { resolve({ code: this.statusCode, body: o }); } };
    engine({ method, url, body }, res);
  });
  const st = await call('GET');
  t('status', st.code === 200 && st.body.sources.youtube);
  const c = await call('POST', { action: 'code', posts: [{ id: '1', text: 'Friends on our trip still owe me money from March, I feel awkward asking' }] });
  t('code endpoint', c.code === 200 && c.body.rows.length === 1, JSON.stringify(c.body).slice(0, 120));
  const bad = await call('POST', { action: 'nope' });
  t('bad action', bad.code === 400);
}

section('Settle Check: ledger (all maths in code)');
{
  const exp = [
    { description: 'Villa', amount: 9000, paid_by: 'Asha', split_among: ['Asha', 'Rohan', 'Meera'] },
    { description: 'Cab', amount: 1200, paid_by: 'Rohan', split_among: ['Asha', 'Rohan', 'Meera'] },
    { description: 'Dinner', amount: 2400, paid_by: 'Meera', split_among: ['Asha', 'Rohan', 'Meera'] },
  ];
  const { balances } = pairBalances({ me: 'Rohan', expenses: exp });
  const asha = balances.find(b => b.person === 'Asha'), meera = balances.find(b => b.person === 'Meera');
  t('owe Asha 2600', asha.net === -2600, asha.net);
  t('owe Meera 400', meera.net === -400, meera.net);
  t('breakdown lines', asha.items.length === 2);
  const full = matchOutside({ me: 'Rohan', balances, outside: [{ from: 'Rohan', to: 'Meera', amount: 400 }] });
  t('full payment closes', full.actions[0].type === 'settles_fully' && full.left.find(l => l.person === 'Meera').net === 0);
  const part = matchOutside({ me: 'Rohan', balances, outside: [{ from: 'Rohan', to: 'Asha', amount: 3000 / 1 - 400 * 0 - 2000 }] });
  t('partial payment', part.actions[0].type === 'partial' && part.left.find(l => l.person === 'Asha').net === -1600);
  const over = matchOutside({ me: 'Rohan', balances, outside: [{ from: 'Rohan', to: 'Meera', amount: 800 }] });
  t('paid one item, not the net', over.actions[0].type === 'overpaid' && over.left.find(l => l.person === 'Meera').net === 400);
  const wrong = matchOutside({ me: 'Rohan', balances, outside: [{ from: 'Asha', to: 'Rohan', amount: 500 }] });
  t('wrong direction flagged', wrong.actions[0].type === 'wrong_direction');
  const dup = pairBalances({ me: 'Rohan', expenses: [...exp, exp[0]] });
  t('duplicate flagged', dup.checks.some(c => c.type === 'possible_duplicate'));
  const bad = pairBalances({ me: 'Rohan', expenses: [{ description: 'Hotel', amount: 3000, paid_by: 'Asha', split_among: ['Asha', 'Rohan'], shares: { Asha: 1000, Rohan: 1000 } }] });
  t('shares that do not add up flagged', bad.checks.some(c => c.type === 'split_problem'));
  const csv = parseSplitwiseCSV('Date,Description,Category,Cost,Currency,Asha,Rohan\n2026-11-02,Villa,General,9000.00,INR,4500.00,-4500.00\n2026-11-10,Payment,Payment,1000.00,INR,-1000.00,1000.00', 'Rohan');
  t('csv expense', csv.expenses.length === 1 && csv.expenses[0].paid_by === 'Asha' && csv.expenses[0].shares.Rohan === 4500);
  t('csv payment', csv.recorded.length === 1 && csv.recorded[0].from === 'Rohan' && csv.recorded[0].to === 'Asha');
  const csvRun = await settleCheck({ groupText: 'Date,Description,Category,Cost,Currency,Asha,Rohan\n2026-11-02,Villa,General,9000.00,INR,4500.00,-4500.00\n2026-11-10,Payment,Payment,1000.00,INR,-1000.00,1000.00', me: 'Rohan' });
  t('csv works without the model', csvRun.cards[0].open_now === -3500 && /csv/.test(csvRun.coder), JSON.stringify(csvRun.cards[0]).slice(0, 100));
  let threw = false; try { await settleCheck({ groupText: 'Asha paid 900 for dinner, split with me', me: 'R' }); } catch { threw = true; }
  t('free text needs the model, clear error', threw);
}

section('Settle Check: grounding of model output');
{
  const text = 'Asha paid 9000 for the villa, split between me, Asha and Meera. Sent 3000 to Ashu on GPay';
  const x = cleanExtraction({ me: 'Rohan', people: ['Asha', 'Meera'], aliases: [{ alias: 'Ashu', name: 'Asha' }], group_type: 'trip', currency: 'INR',
    expenses: [{ description: 'villa', date: '', amount: 9000, paid_by: 'Asha', split_among: ['Asha', 'me', 'Meera'], shares: [], source_line: 'Asha paid 9000 for the villa' },
      { description: 'invented', date: '', amount: 5000, paid_by: 'Meera', split_among: ['me', 'Meera'], shares: [], source_line: 'Meera paid 5000 for shopping' }],
    recorded_payments: [], outside_payments: [{ from: 'me', to: 'Ashu', amount: 3000, date: '', method: 'GPay', source_line: 'Sent 3000 to Ashu on GPay' }], unclear: [] }, text);
  t('invented expense dropped', x.expenses.length === 1 && x.dropped.length === 1);
  t('"me" mapped to user', x.expenses[0].split_among.includes('Rohan'));
  t('alias mapped', x.outside[0].to === 'Asha');
  const r = buildResult(x, 'test');
  t('paid outside -> record it', r.cards[0].status === 'paid_outside_record_it' && r.cards[0].open_now === 0);
  t('dropped item reported', r.checks.some(c => c.type === 'not_found_in_text'));
  t('no contact or payment actions', !/send reminder|pay now|upi:\/\//i.test(JSON.stringify(r)));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
