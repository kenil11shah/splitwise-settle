const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const inr = n => '₹' + Math.abs(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const STATUS = { paid_outside_record_it: 'Paid outside the app: record it', part_paid: 'Partly paid', paid_record_new_direction: 'Overpaid: record it', you_owe: 'You owe', owed_to_you: 'They owe you', settled: 'Settled' };

const SAMPLES = {
  trip: {
    me: 'Rohan',
    group: `Goa trip Nov 2026
Asha paid 9,000 for the villa (3 nights), split between me, Asha and Meera
I paid the airport cab 1,200 for all 3
Meera paid dinner at the shack 2.4k, all 3
Ashu paid scooter rent 1,500 for her and me only
Asha paid 9,000 for the villa (3 nights), split between me, Asha and Meera`,
    pay: `Sent Rs 3,000 to Asha Sharma on GPay, 12 Nov
gave meera 400 cash at the airport`,
  },
  flat: {
    me: 'Kabir',
    group: `Flat 302 Oct
rent 36000 - Neha ne pay kiya, teeno mein equally
wifi 999 maine bhara, sab ka
groceries DMart 2,340 Arjun, sirf Arjun aur main
electricity 1,860 - Neha, teeno`,
    pay: `UPI/CR/... Rs.12,000 debited to NEHA K on 05-11 (rent)
paid arjun 1170 on phonepe`,
  },
  csv: {
    me: 'Rohan',
    group: `Date,Description,Category,Cost,Currency,Asha,Rohan,Meera
2026-11-02,Villa,General,9000.00,INR,6000.00,-3000.00,-3000.00
2026-11-03,Cab,Transportation,1200.00,INR,-400.00,800.00,-400.00
2026-11-03,Dinner,Dining out,2400.00,INR,-800.00,-800.00,1600.00
2026-11-10,Payment,Payment,1000.00,INR,-1000.00,1000.00,0.00`,
    pay: `Sent 1600 to Asha on GPay 20 Nov`,
  },
};

document.querySelectorAll('[data-s]').forEach(b => b.onclick = () => {
  const s = SAMPLES[b.dataset.s];
  $('#me').value = s.me; $('#group').value = s.group; $('#pay').value = s.pay;
});

function render(r) {
  $('#out').hidden = false;
  const how = String(r.coder || '').startsWith('csv') ? 'Read directly from the Splitwise export. No AI was needed.' : `Your text was read by the AI model ${r.coder}. All the maths was done by normal code.`;
  $('#summary').innerHTML = `<b>${esc(r.summary)}</b><br><span class="small muted">${esc(how)}</span>`;
  $('#cards').innerHTML = r.cards.map(c => `
    <div class="pcard">
      <h3><span>${esc(c.person)}</span><span><span class="chip ${c.status}">${esc(STATUS[c.status] || c.status)}</span> <span class="amt">${c.open_now === 0 ? inr(c.total_before_outside) : inr(c.open_now)}</span></span></h3>
      <div class="next">${esc(c.next_step)}</div>
      ${c.outside_payments.map(a => `<p class="small"><b>Payment found in your text:</b> ${esc(a.detail)}</p>`).join('')}
      <details><summary>How this balance was calculated (${c.built_from.length} expense${c.built_from.length > 1 ? 's' : ''})</summary>
        <div class="scroll"><table><tr><th>Expense</th><th>Date</th><th>Effect on your balance</th><th>How it was worked out</th></tr>${c.built_from.map(i => `<tr><td>${esc(i.what)}</td><td>${esc(i.date)}</td><td>${esc(i.effect_text)}</td><td class="small muted">${esc(i.why)}</td></tr>`).join('')}</table></div>
      </details>
    </div>`).join('') || '';
  const flags = [
    ...r.checks.map(c => `<div class="flag">${esc(c.detail)}</div>`),
    ...r.unmatched_payments.filter(a => a.type !== 'overpaid').map(a => `<div class="flag">${esc(a.detail)}</div>`),
    ...r.questions.map(q => `<div class="flag">The AI was not sure about this line: "${esc(q.line)}". ${esc(q.question)}</div>`),
  ];
  $('#flags').innerHTML = flags.length ? `<h3>Please check these first</h3>${flags.join('')}` : '';
  $('#raw').textContent = JSON.stringify(r.understood, null, 2);
  $('#out').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

$('#go').onclick = async () => {
  $('#go').disabled = true; $('#msg').textContent = 'Reading your text and checking the numbers. This takes about 10 seconds...';
  try {
    const res = await fetch('/api/settle', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ me: $('#me').value, group_text: $('#group').value, payments_text: $('#pay').value }) });
    const r = await res.json();
    if (!res.ok || r.error) throw new Error(r.error || 'Something went wrong');
    render(r); $('#msg').textContent = '';
  } catch (e) { $('#msg').innerHTML = `<span class="err">${esc(e.message)}</span>`; }
  $('#go').disabled = false;
};
