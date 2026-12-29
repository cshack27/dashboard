// A greeting above the picture. It changes with the time of day and every two hours.
// Click it to set your name. The name stays in your browser, not in this public file.

// Add, remove or reword anything here. {name} becomes your name.
const GREETINGS = {
  morning:   ['Good morning, {name}', 'Morning, {name}. Coffee first', 'Hello, {name}. Make it a good one', 'Fresh start today, {name}'],
  afternoon: ['Good afternoon, {name}', 'Hope the day is going well, {name}', 'Halfway there, {name}', 'Keep it rolling, {name}'],
  evening:   ['Good evening, {name}', 'Nice work today, {name}', 'Time to unwind, {name}', 'Evening, {name}'],
  night:     ['Up late, {name}?', 'Good night, {name}', 'The mountain is asleep, {name}', 'Get some rest, {name}'],
  friday:    ['Happy Friday, {name}', 'Almost the weekend, {name}'],
  weekend:   ['Happy {day}, {name}', 'Get outside today, {name}', 'No alarms today, {name}'],
  newyear:   ['Happy New Year, {name}']
};

const line = document.createElement('button');
line.title = 'Click to set your name';
line.style.cssText = 'position:absolute;left:0;bottom:calc(100% + .9rem);width:100%;padding:0;text-align:left;font:600 1.6rem/1.2 Fraunces,Georgia,serif;color:var(--ink)';

// Put the picture in a wrapper so the greeting can sit on top of it
const pic = document.getElementById('pic'), wrap = document.createElement('div');
wrap.style.position = 'relative';
pic.replaceWith(wrap);
wrap.append(line, pic);
const narrow = matchMedia('(max-width:900px)');
const place = () => { line.style.position = narrow.matches ? 'static' : 'absolute'; line.style.marginBottom = narrow.matches ? '1rem' : ''; };
narrow.addEventListener('change', place); place();

let name = '';
try { name = localStorage.getItem('dash.name') || ''; } catch {}

function greet() {
  const now = new Date(), hour = now.getHours(), day = now.getDay();
  const time = hour < 5 || hour >= 22 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  let list = GREETINGS[time];
  if (time !== 'night' && day === 5) list = [...list, ...GREETINGS.friday];
  if (time !== 'night' && (day === 0 || day === 6)) list = [...list, ...GREETINGS.weekend];
  if (now.getMonth() === 0 && now.getDate() === 1) list = GREETINGS.newyear;
  const turn = Math.floor(hour / 2) + now.getDate() * 5;
  const text = list[turn % list.length].replace('{day}', now.toLocaleDateString('en-US', { weekday: 'long' }));
  line.textContent = name ? text.replace('{name}', name) : text.replace(/,? ?\{name\}/, '');
}
line.onclick = () => {
  const answer = prompt('What should I call you?', name);
  if (answer === null) return;
  name = answer.trim().slice(0, 24);
  try { localStorage.setItem('dash.name', name); } catch {}
  greet();
};
greet();
setInterval(greet, 60000);
