const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const GROUP = { trip: 'Trips', flatmates: 'Flatmates', couple: 'Couples', colleagues: 'Colleagues', family: 'Family', friends_general: 'Friends', unknown: 'Not clear from the post' };
const SRC = { play_splitwise: 'Splitwise review on the Play Store', play_splitkaro: 'Splitkaro review on the Play Store', play_competitors: 'Review of another split app', youtube: 'YouTube comment', articles: 'Article' };
const api = (body) => fetch('/api/engine', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
let livePosts = [];

function renderSnapshot(s) {
  const a = s.analysis, m = s.meta;
  $('#snapMeta').textContent = `This run was done on ${m.run_date} using the AI model ${m.coder}. It collected ${m.collected.toLocaleString('en-IN')} public posts. ${a.posts.toLocaleString('en-IN')} of them mentioned owing or settling money, the AI confirmed that ${a.relevant} were really about it, and ${a.with_blocker} gave a clear reason why a balance stayed unpaid.`;
  const top = a.blockers[0];
  $('#stats').innerHTML = [
    [m.collected.toLocaleString('en-IN'), 'public posts were read.'],
    [a.relevant, 'posts were about owing and settling money, and were labelled by the AI.'],
    [`${top.label}`, `This is the biggest problem the app can fix (score ${top.score}).`],
  ].map(([b, t]) => `<div class="stat"><b>${esc(b)}</b><span>${esc(t)}</span></div>`).join('');
  const max = Math.max(...a.blockers.map(b => b.score), 1);
  $('#opps').innerHTML = '<tr><th>Why the balance stays unpaid</th><th>Number of posts</th><th>Share of posts</th><th>Money stayed unpaid</th><th>How much the app can fix it</th><th>Score</th><th></th></tr>' + a.blockers.filter(b => b.n).map(b => `
    <tr><td><b>${esc(b.label)}</b><br><span class="small muted">Where it breaks: ${esc(b.metric_node)}</span>${b.quotes[0] ? `<blockquote>"${esc(b.quotes[0].quote)}"<small>${esc(SRC[b.quotes[0].source] || b.quotes[0].source)}</small></blockquote>` : ''}</td>
    <td>${b.n}</td><td>${b.share}%</td><td>${b.n ? Math.round(100 * b.stays_open / b.n) : 0}%</td><td><span class="tag ${b.controllable}">${esc(plain('control', b.controllable))}</span></td><td>${b.score}</td>
    <td style="width:18%"><div class="bar"><i style="width:${100 * b.score / max}%"></i></div></td></tr>`).join('');
  const sr = a.blockers.filter(b => ['doubt_about_balance', 'paid_but_not_recorded', 'partial_or_item_settle'].includes(b.id));
  const srN = sr.reduce((x, b) => x + b.n, 0);
  $('#pick').innerHTML = `<blockquote><b>Chosen opportunity: the balance is not ready to be settled.</b> Three of the reasons describe the same problem. People do not trust the balance the app shows, or they already paid on UPI or in cash in a way the app cannot record. Together these are ${srN} of the ${a.with_blocker} posts that gave a reason (${Math.round(1000 * srN / a.with_blocker) / 10}%). The app can fix all three without reminders, rewards or changes to payments. When I checked the AI against my own labels, it often mixed these three up, so I treat them as one problem area.</blockquote>`;
  $('#groups').innerHTML = '<tr><th>Type of group</th><th>Posts</th><th>Said they settle fast</th><th>Said money stays unpaid</th><th>Most common reasons (number of posts)</th></tr>' + a.groups.sort((x, y) => y.n - x.n).map(g => `<tr><td>${esc(GROUP[g.id] || g.id)}</td><td>${g.n}</td><td>${g.settles_fast}</td><td>${g.stays_open}</td><td class="small">${g.top_blockers.map(esc).join('<br>')}</td></tr>`).join('');
  const list = (obj, field) => Object.entries(obj).filter(([k]) => !['unknown', 'not_mentioned', 'none'].includes(k)).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${esc(plain(field, k))}: <b>${v}</b>`).join(' &middot; ');
  $('#chan').innerHTML = `<p class="small">Numbers are posts. Posts that did not say are left out.</p><p class="small"><b>How the money was paid</b><br>${list(a.channel, 'channel')}</p><p class="small"><b>Whether they trust the numbers</b><br>${list(a.trust, 'trust')}</p><p class="small"><b>The writer's role in the group</b><br>${list(a.role, 'role')}</p><p class="small"><b>What the writer was doing</b><br>${list(a.stage, 'stage')}</p>`;
  const b = a.bias;
  $('#bias').innerHTML = `<div class="grid2"><div class="small">
    <p><b>Unhappy people post more.</b> Of the labelled reviews with a star rating, ${b.rating_dist[0] + b.rating_dist[1]} gave 1 or 2 stars and ${b.rating_dist[3] + b.rating_dist[4]} gave 4 or 5 stars (${b.positive_share}% positive). Splitwise's overall store rating is much higher than that. So these numbers show what hurts people, not how many users it hurts.</p>
    <p><b>People who settle easily rarely post.</b> Only ${b.settles_fast} posts say balances get cleared quickly, while ${b.stays_open} say money stays unpaid. I kept the happy posts and read them to learn what fast settlers do, for example settling together at the end of a trip.</p></div><div class="small">
    <p><b>How I made up for this.</b> The ranking uses how often money stays unpaid and how much the app can fix it, not just how many people complain. Results are split by type of group. Posts from India are marked (${b.india} posts), and articles from Indian websites add context that reviews do not have.</p>
    <p><b>What it cannot see.</b> It cannot see groups that never post online. That is why these findings are a starting point, and talking to real users is the next step.</p></div></div>`;
}

async function init() {
  const st = await fetch('/api/engine').then(r => r.json()).catch(() => ({}));
  $('#src').innerHTML = Object.entries(st.sources || {}).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
  if (!st.gemini_key_set) $('#useLLM').checked = false;
  const snap = await fetch('/api/engine?snapshot=1').then(r => r.json()).catch(() => null);
  if (snap && snap.analysis) renderSnapshot(snap); else $('#snapMeta').textContent = 'The saved results could not be loaded. Please refresh the page.';
}

$('#collect').onclick = async () => {
  $('#collect').disabled = true; $('#collectMsg').textContent = 'Collecting posts. This can take 20 to 40 seconds...';
  try {
    const r = await api({ action: 'collect', source: $('#src').value, limitPages: 3 });
    if (r.error) throw new Error(r.error);
    livePosts = r.kept;
    $('#collectMsg').textContent = `${r.total} posts were read and ${r.kept.length} of them are about owing or settling money. Click "Label up to 20 posts" next.`;
    $('#code').disabled = !livePosts.length;
  } catch (e) { $('#collectMsg').innerHTML = `<span class="err">${esc(e.message)}</span>`; }
  $('#collect').disabled = false;
};
$('#paste').oninput = () => { $('#code').disabled = !$('#paste').value.trim() && !livePosts.length; };

$('#code').onclick = async () => {
  const pasted = $('#paste').value.split('\n').map(s => s.trim()).filter(Boolean).map((t, i) => ({ id: `P${i + 1}`, source: 'pasted', text: t }));
  const posts = (pasted.length ? pasted : livePosts).slice(0, 20);
  $('#code').disabled = true; $('#codeMsg').textContent = 'Labelling the posts...';
  try {
    const r = await api({ action: 'code', posts, useLLM: $('#useLLM').checked });
    if (r.error) throw new Error(r.error);
    $('#codeMsg').textContent = `Labelled by ${r.coder}. The checker had to fix ${r.issues.length} of the answers.`;
    const byId = Object.fromEntries(posts.map(p => [p.id, p]));
    $('#liveTable').innerHTML = '<tr><th>Post</th><th>Type of group</th><th>Why money stays unpaid</th><th>How they paid</th><th>Settled fast or not</th><th>What they want</th></tr>' + r.rows.map(x => `<tr><td class="small">${esc(byId[x.id]?.text.slice(0, 220))}${x.quote ? `<br><span class="muted">Key quote: "${esc(x.quote)}"</span>` : ''}${x.relevant ? '' : '<br><span class="muted">(This post is not about settling money.)</span>'}</td><td>${esc(GROUP[x.group_type] || x.group_type)}</td><td>${esc(plain('blocker', x.blocker))}</td><td>${esc(plain('channel', x.channel))}</td><td>${esc(plain('speed', x.speed))}</td><td class="small">${esc(x.unmet_need)}</td></tr>`).join('');
  } catch (e) { $('#codeMsg').innerHTML = `<span class="err">${esc(e.message)}</span>`; }
  $('#code').disabled = false;
};

init();
