// Shows your next events, using the private address of your calendar script.
// That address is saved in this browser only. Never put it in this public file.

// ---- Easy things to change ----
const ROWS = 8;              // most events to show
const REFRESH_MINUTES = 10;  // how often to check for changes

const list = document.getElementById('plan');
const saved = key => { try { return JSON.parse(localStorage.getItem('dash.' + key)); } catch { return null; } };
const save = (key, value) => { try { localStorage.setItem('dash.' + key, JSON.stringify(value)); } catch {} };
const make = (tag, text, css) => { const e = document.createElement(tag); if (text) e.textContent = text; if (css) e.style.cssText = css; return e; };

list.style.cssText = 'display:grid;grid-template-columns:auto auto minmax(0,1fr);gap:.55rem 1.1rem;font-size:1.15rem;line-height:1.3;align-items:baseline';
let events = saved('plan') || [], problem = '';

const midnight = (d = new Date(), plus = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus);
const when = (text, allDay) => { if (!allDay) return new Date(text); const [y, m, d] = text.split('-'); return new Date(y, m - 1, d); };
const clock = d => { const h24 = saved('cfg')?.clock === '24'; return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: d.getMinutes() || h24 ? '2-digit' : undefined, hour12: !h24 }); };
const short = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
function dayName(d) {
  if (+d === +midnight()) return 'Today';
  if (+d === +midnight(new Date(), 1)) return 'Tomorrow';
  return d.toLocaleDateString('en-US', { weekday: 'long' });
}

function note(text, action) {
  const row = make(action ? 'button' : 'li', text, 'grid-column:1/-1;text-align:left;padding:0;color:var(--mute)');
  if (action) row.onclick = action;
  list.replaceChildren(row);
}

function draw() {
  if (!saved('calendar')) return note('Connect your calendar', connect);
  if (problem && !events.length) return note(problem, connect);
  const now = new Date(), today = midnight();
  const coming = events
    .map(e => ({ ...e, from: when(e.start, e.allDay), to: when(e.end, e.allDay) }))
    .filter(e => e.to > now)
    .map(e => ({ ...e, day: e.from < today ? today : midnight(e.from) }))       // one already under way counts as today
    .sort((a, b) => a.day - b.day || b.allDay - a.allDay || a.from - b.from);
  const rows = [];
  const cell = (text, css) => rows.push(make('li', text, css));
  if (!coming.length || +coming[0].day !== +today) { cell('Today', 'font-weight:600'); cell('Nothing scheduled', 'grid-column:2/-1;color:var(--mute)'); }
  let last = null;
  for (const e of coming.slice(0, ROWS)) {
    const going = !e.allDay && e.from <= now;
    cell(+e.day === last ? '' : dayName(e.day), 'font-weight:600'); last = +e.day;
    cell(e.allDay ? 'All day' : going ? 'Now' : clock(e.from), 'color:' + (going ? 'var(--hot)' : 'var(--mute)'));
    const title = make('li', '', 'display:flex;align-items:baseline;white-space:nowrap');
    const dot = make('span', '', 'flex:none;width:.6rem;height:.6rem;border-radius:50%;margin-right:.6rem');
    dot.style.background = `color-mix(in srgb, ${e.color} 80%, white)`;
    title.append(dot, make('span', e.title, 'overflow:hidden;text-overflow:ellipsis')); title.title = e.title;
    const lastDay = midnight(e.to, e.allDay ? -1 : 0);                           // all-day events end at the next midnight
    const until = going ? 'until ' + clock(e.to) : e.allDay && lastDay > e.day ? 'through ' + short(lastDay) : '';
    if (until) title.append(make('span', until, 'flex:none;color:var(--mute);margin-left:.6rem'));
    rows.push(title);
  }
  if (coming.length > ROWS) { cell(''); cell(`${coming.length - ROWS} more this week`, 'grid-column:2/-1;color:var(--mute)'); }
  list.replaceChildren(...rows);
  list.title = problem;
}

async function refresh() {
  const address = saved('calendar');
  if (!address) return draw();
  try {
    const reply = await fetch(address, { credentials: 'omit', signal: AbortSignal.timeout(30000) });
    const data = await reply.json();
    if (!Array.isArray(data.events)) throw Error('No events in the reply');
    events = data.events; problem = ''; save('plan', events);
  } catch (error) {
    console.warn('Schedule:', error);
    problem = "Couldn't reach your calendar. Click to check the address.";
  }
  draw();
}

function connect() {
  const answer = prompt('Paste the web app address from Google Apps Script:', saved('calendar') || '');
  if (answer === null) return;
  const address = answer.trim();
  if (address && !/^https:\/\/script\.google\.com\/.+\/exec$/.test(address)) return alert('That address should start with https://script.google.com/ and end with /exec');
  events = []; save('plan', events); save('calendar', address);
  if (address) note('Loading your schedule');
  refresh();
}

// The word Schedule opens Google Calendar. Hold Option (Alt on Windows) and click it to change the script address
list.previousElementSibling.onclick = e => { if (e.altKey) { e.preventDefault(); connect(); } };
draw(); refresh();
setInterval(refresh, REFRESH_MINUTES * 60000);
setInterval(draw, 60000);
addEventListener('online', refresh);
