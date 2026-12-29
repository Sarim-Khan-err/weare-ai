const EXAMPLES = {
  client: `Sara: Thanks for coming in. We liked the first version.
Me: Great. I'll send you the updated proposal by Friday.
Sara: Perfect. I'll share the brand files tomorrow.
Me: Should we still launch in February?
Sara: No, let's move the launch to March.
Me: Agreed, March it is. I'll also call Bilal on Monday about the budget.`,
  mixed: `Ali: Yaar, client ka logo kab tak mil jaye ga?
Me: Main kal tak logo bhej dunga.
Ali: Theek hai. Main Friday ko invoice bana ke bhej dunga.
Me: Great, aur Monday ko 3 baje meeting rakh lete hain.`,
  ask: `Omar: It was good to meet you. The pilot sounds useful for our sales team.
Me: Thanks Omar. I'll send you the pricing by Thursday.
Me: Hey Dot, email Omar a thank you and say the pricing is coming by Thursday.`,
  forget: `Hina: Can I tell you something private about the job offer?
Me: Of course.
Me: Dot, forget that.`,
};
const $ = (id) => document.getElementById(id);
const text = $('text'), status = $('status'), results = $('results'), go = $('go');
const chips = [...document.querySelectorAll('[data-ex]')];
let current = ''; // the conversation the results on screen came from

/** Text always goes in as text, never as HTML: it comes from visitors and an AI model. */
function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(Boolean));
  return n;
}
function say(msg, error = false) { status.textContent = msg; status.classList.toggle('error', error); }
function pick(name) {
  text.value = EXAMPLES[name];
  chips.forEach((c) => c.setAttribute('aria-pressed', c.dataset.ex === name));
}
chips.forEach((c) => c.addEventListener('click', () => { pick(c.dataset.ex); results.hidden = true; say(''); }));
text.addEventListener('input', () => chips.forEach((c) => c.setAttribute('aria-pressed', false)));
pick('client');

async function api(path, body) {
  let res;
  try {
    res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, tz: -new Date().getTimezoneOffset() }) });
  } catch { throw new Error('Could not reach the demo. Check your connection and try again.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  go.disabled = true; results.hidden = true; say('Reading the conversation…');
  try {
    const sent = text.value;
    const data = await api('/api/read', { text: sent });
    current = sent; say(''); show(data);
  } catch (err) { say(err.message, true); } finally { go.disabled = false; }
});

const when = (iso) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });

function card(item) {
  const box = el('div', { className: 'card' },
    el('b', { textContent: item.title }),
    item.who && el('span', { className: 'meta', textContent: `With ${item.who}` }),
    item.due_at && el('div', { className: 'due', textContent: when(item.due_at) }),
    item.said && el('q', { textContent: item.said }));
  if (item.kind === 'task' && item.who && item.owed !== 'unknown') {
    const b = el('button', { type: 'button', textContent: item.owed === 'them' ? 'Draft a reminder' : 'Draft a follow-up' });
    b.addEventListener('click', async () => {
      b.disabled = true; b.textContent = 'Writing…';
      try { b.replaceWith(draftCard(await api('/api/draft', { text: current, task: item }))); }
      catch (err) { say(err.message, true); b.disabled = false; b.textContent = 'Try again'; }
    });
    box.append(b);
  }
  return box;
}

let n = 0;
function draftCard(a) {
  const id = `d${++n}`, d = a.draft;
  const box = el('div', { className: 'card draft' }, el('b', { textContent: a.title }));
  const field = (name, label, value, rows) => {
    const f = el(rows ? 'textarea' : 'input', { id: id + name, value: value ?? '' });
    if (rows) f.rows = rows;
    box.append(el('label', { htmlFor: id + name, textContent: label }), f);
  };
  const mail = a.kind === 'email' || a.kind === 'message';
  if (mail) {
    field('to', 'To', (d.to ?? []).join(', '));
    if (a.kind === 'email') field('subject', 'Subject', d.subject);
    field('body', 'Message', d.body, 6);
  } else {
    if (d.when) box.append(el('div', { className: 'due', textContent: when(d.when) }));
    if (d.steps?.length) box.append(el('ol', {}, ...d.steps.map((s) => el('li', { textContent: s }))));
  }
  const yes = el('button', { type: 'button', className: 'primary', textContent: 'Approve' });
  const no = el('button', { type: 'button', textContent: 'Dismiss' });
  const finish = (msg) => { box.classList.add('done'); box.replaceChildren(el('b', { textContent: a.title }), el('span', { className: 'meta', textContent: msg })); };
  yes.addEventListener('click', () => finish(a.kind === 'email'
    ? 'Approved. In the app, this email would now go from your own Gmail. The demo sends nothing.'
    : 'Approved. This is only a demo, so nothing was done.'));
  no.addEventListener('click', () => finish('Dismissed. Nothing was sent.'));
  box.append(el('div', { className: 'actions' }, yes, no));
  return box;
}

function show(r) {
  results.replaceChildren(); results.hidden = false;
  if (r.forgotten) {
    results.append(el('div', { className: 'card done' }, el('b', { textContent: 'Forgotten' }),
      el('span', { className: 'meta', textContent: 'You asked Dot to forget, so nothing was kept or sent to the AI.' })));
    return;
  }
  const items = r.items ?? [], tasks = items.filter((i) => i.kind === 'task');
  const group = (title, list, empty) => el('div', {}, el('h2', { textContent: title }),
    ...(list.length ? list.map(card) : empty ? [el('p', { className: 'none', textContent: empty })] : []));
  if (r.summary) results.append(el('p', { className: 'summary', textContent: r.summary }));
  if (r.drafts?.length) results.append(el('h2', { textContent: 'Waiting for your OK' }), ...r.drafts.map(draftCard));
  if (r.draftFailed) say('Dot found your request but could not write the draft. Please try again.', true);
  results.append(el('div', { className: 'grid' },
    group('You promised', tasks.filter((t) => t.owed === 'me'), 'Nothing found.'),
    group('Promised to you', tasks.filter((t) => t.owed === 'them'), 'Nothing found.')));
  const unsure = tasks.filter((t) => t.owed !== 'me' && t.owed !== 'them');
  if (unsure.length) results.append(group('Someone promised', unsure));
  const rest = items.filter((i) => ['decision', 'event', 'idea'].includes(i.kind));
  if (rest.length) results.append(group('Also worth remembering', rest));
  if (!r.speakers) results.append(el('p', { className: 'meta', textContent: 'Add a name at the start of every line so Dot can tell who promised what.' }));
}
