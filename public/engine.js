const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const GROUP = { trip: 'Trips', flatmates: 'Flatmates', couple: 'Couples', colleagues: 'Colleagues', family: 'Family', friends_general: 'Friends (outings)', unknown: 'Not clear' };
const SRC = { play_splitwise: 'Play Store: Splitwise', play_splitkaro: 'Play Store: Splitkaro', play_competitors: 'Play Store: rivals', youtube: 'YouTube', articles: 'Articles' };
const api = (body) => fetch('/api/engine', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
let livePosts = [];

function renderSnapshot(s) {
  const a = s.analysis, m = s.meta;
  $('#snapMeta').textContent = `Run on ${m.run_date}. Coded by ${m.coder}. ${m.collected.toLocaleString('en-IN')} public posts collected, ${a.posts.toLocaleString('en-IN')} passed the settling filter, ${a.relevant} were about settling, ${a.with_blocker} named a reason balances stay open.`;
  const top = a.blockers[0];
  $('#stats').innerHTML = [
    [m.collected.toLocaleString('en-IN'), 'public posts read'],
    [a.relevant, 'posts about owing and settling, coded'],
    [`${top.label}`, `top opportunity (score ${top.score})`],
  ].map(([b, t]) => `<div class="stat"><b>${esc(b)}</b><span>${esc(t)}</span></div>`).join('');
  const max = Math.max(...a.blockers.map(b => b.score), 1);
  $('#opps').innerHTML = '<tr><th>Why balances stay open</th><th>Posts</th><th>Share</th><th>Stays open</th><th>Product can fix</th><th>Score</th><th></th></tr>' + a.blockers.filter(b => b.n).map(b => `
    <tr><td><b>${esc(b.label)}</b><br><span class="small muted">${esc(b.metric_node)}</span>${b.quotes[0] ? `<blockquote>"${esc(b.quotes[0].quote)}"<small>${esc(SRC[b.quotes[0].source] || b.quotes[0].source)}, ${esc(GROUP[b.quotes[0].group] || '')}</small></blockquote>` : ''}</td>
    <td>${b.n}</td><td>${b.share}%</td><td>${b.n ? Math.round(100 * b.stays_open / b.n) : 0}%</td><td><span class="tag ${b.controllable}">${b.controllable}</span></td><td>${b.score}</td>
    <td style="width:18%"><div class="bar"><i style="width:${100 * b.score / max}%"></i></div></td></tr>`).join('');
  const sr = a.blockers.filter(b => ['doubt_about_balance', 'paid_but_not_recorded', 'partial_or_item_settle'].includes(b.id));
  const srN = sr.reduce((x, b) => x + b.n, 0);
  $('#pick').innerHTML = `<blockquote><b>Chosen opportunity: the balance is not "settle-ready".</b> Three high-fit reasons describe one gap: people doubt the single number they see, or the money already moved on UPI or cash in a way the app cannot record. Together they are ${srN} of ${a.with_blocker} posts with a blocker (${Math.round(1000 * srN / a.with_blocker) / 10}%), all fixable without reminders, rewards or payment changes. The golden set showed the engine cannot reliably tell these three apart, so they are treated as one area.</blockquote>`;
  $('#groups').innerHTML = '<tr><th>Group</th><th>Posts</th><th>Settles fast</th><th>Stays open</th><th>Top reasons</th></tr>' + a.groups.sort((x, y) => y.n - x.n).map(g => `<tr><td>${esc(GROUP[g.id] || g.id)}</td><td>${g.n}</td><td>${g.settles_fast}</td><td>${g.stays_open}</td><td class="small">${g.top_blockers.map(esc).join('<br>')}</td></tr>`).join('');
  const list = (obj, labels = {}) => Object.entries(obj).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${esc(labels[k] || k.replace(/_/g, ' '))}: <b>${v}</b>`).join(' &middot; ');
  $('#chan').innerHTML = `<p class="small"><b>Channel</b><br>${list(a.channel)}</p><p class="small"><b>Trust</b><br>${list(a.trust)}</p><p class="small"><b>Writer's role</b><br>${list(a.role)}</p><p class="small"><b>Stage</b><br>${list(a.stage)}</p>`;
  const b = a.bias;
  $('#bias').innerHTML = `<div class="grid2"><div class="small">
    <p><b>Complaints are over-represented.</b> Of coded reviews with a star rating, ${b.rating_dist[0] + b.rating_dist[1]} are 1-2 stars and ${b.rating_dist[3] + b.rating_dist[4]} are 4-5 stars (${b.positive_share}% positive), while the Splitwise store rating is far higher. So counts show what hurts, not how many users it hurts.</p>
    <p><b>Quiet settling leaves no trace.</b> Only ${b.settles_fast} posts describe balances clearing fast against ${b.stays_open} that stay open. The engine codes happy posts too, and reads them for what fast settlers do (for example, settling together at the end of the trip).</p></div><div class="small">
    <p><b>How it compensates.</b> Every blocker shows both a plain share and a share weighted by helpful votes, results are split by group type, India posts are flagged (${b.india} here), and articles from Indian outlets add context that reviews lack.</p>
    <p><b>What it cannot see.</b> Groups that never post. That gap is why the findings are a starting point for research, not the answer.</p></div></div>`;
}

async function init() {
  const st = await fetch('/api/engine').then(r => r.json()).catch(() => ({}));
  $('#src').innerHTML = Object.entries(st.sources || {}).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
  if (!st.gemini_key_set) $('#useLLM').checked = false;
  const snap = await fetch('/api/engine?snapshot=1').then(r => r.json()).catch(() => null);
  if (snap && snap.analysis) renderSnapshot(snap); else $('#snapMeta').textContent = 'No saved run yet.';
}

$('#collect').onclick = async () => {
  $('#collect').disabled = true; $('#collectMsg').textContent = 'Collecting (can take 20-40 seconds)...';
  try {
    const r = await api({ action: 'collect', source: $('#src').value, limitPages: 3 });
    if (r.error) throw new Error(r.error);
    livePosts = r.kept;
    $('#collectMsg').textContent = `${r.total} posts read, ${r.kept.length} are about owing or settling. Ready to code.`;
    $('#code').disabled = !livePosts.length;
  } catch (e) { $('#collectMsg').innerHTML = `<span class="err">${esc(e.message)}</span>`; }
  $('#collect').disabled = false;
};
$('#paste').oninput = () => { $('#code').disabled = !$('#paste').value.trim() && !livePosts.length; };

$('#code').onclick = async () => {
  const pasted = $('#paste').value.split('\n').map(s => s.trim()).filter(Boolean).map((t, i) => ({ id: `P${i + 1}`, source: 'pasted', text: t }));
  const posts = (pasted.length ? pasted : livePosts).slice(0, 20);
  $('#code').disabled = true; $('#codeMsg').textContent = 'Coding...';
  try {
    const r = await api({ action: 'code', posts, useLLM: $('#useLLM').checked });
    if (r.error) throw new Error(r.error);
    $('#codeMsg').textContent = `Coded by ${r.coder}. ${r.issues.length} rows needed a fix by the checker.`;
    const byId = Object.fromEntries(posts.map(p => [p.id, p]));
    $('#liveTable').innerHTML = '<tr><th>Post</th><th>Group</th><th>Blocker</th><th>Channel</th><th>Speed</th><th>Need</th></tr>' + r.rows.map(x => `<tr><td class="small">${esc(byId[x.id]?.text.slice(0, 220))}${x.quote ? `<br><span class="muted">Quote: "${esc(x.quote)}"</span>` : ''}${x.relevant ? '' : '<br><span class="muted">(not about settling)</span>'}</td><td>${esc(GROUP[x.group_type] || x.group_type)}</td><td>${esc(x.blocker.replace(/_/g, ' '))}</td><td>${esc(x.channel.replace(/_/g, ' '))}</td><td>${esc(x.speed.replace(/_/g, ' '))}</td><td class="small">${esc(x.unmet_need)}</td></tr>`).join('');
  } catch (e) { $('#codeMsg').innerHTML = `<span class="err">${esc(e.message)}</span>`; }
  $('#code').disabled = false;
};

init();
