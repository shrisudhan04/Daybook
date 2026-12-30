// Draws what electron/small.cjs sends: today's tasks and the next reminder. window.small is preload.cjs.
const $ = (id) => document.getElementById(id);
let data = null;
const ticked = new Set(); // shown as done at once, before the page answers

const make = (tag, className, text) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
};
function check() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', 'M20 6 9 17l-5-5');
  svg.append(path);
  return svg;
}

/** "in 5 min", then the time, with the day when it isn't today. */
function when(iso) {
  const at = new Date(iso);
  const minutes = Math.ceil((at - Date.now()) / 60000);
  if (minutes <= 0) return 'now';
  if (minutes < 60) return `in ${minutes} min`;
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (at.toDateString() === new Date().toDateString()) return time;
  return `${at.toLocaleDateString('en-US', minutes < 6 * 24 * 60 ? { weekday: 'short' } : { month: 'short', day: 'numeric' })}, ${time}`;
}

function row(task) {
  const done = task.done || ticked.has(task.id);
  const li = make('li', [done && 'is-done', !done && task.late && 'is-late'].filter(Boolean).join(' '));
  li.dataset.priority = task.priority || 'medium';
  const tick = make('button', 'tick');
  tick.type = 'button';
  tick.disabled = done;
  tick.setAttribute('aria-label', done ? `${task.title}, done` : `Mark ${task.title} as done`);
  const ring = make('i');
  ring.append(check());
  tick.append(ring);
  tick.onclick = () => {
    ticked.add(task.id);
    draw();
    window.small.act(task.id, 'done');
    // Not saved after all: it shows as open again.
    setTimeout(() => ticked.delete(task.id) && draw(), 15000);
  };
  const open = make('button', 'task');
  open.type = 'button';
  open.title = task.title;
  open.append(make('span', 'title', task.title));
  if (task.when && !done) open.append(make('span', 'when', task.when));
  open.onclick = () => window.small.act(task.id, 'open');
  li.append(tick, open);
  return li;
}

function draw() {
  if (!data) return;
  document.documentElement.dataset.theme = data.theme;
  const tasks = data.tasks || [];
  const left = tasks.filter((t) => !t.done && !ticked.has(t.id)).length;
  $('day').textContent = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  $('left').textContent = left ? `${left} left` : '';
  const top = $('tasks').scrollTop;
  $('tasks').replaceChildren(...tasks.map(row));
  $('tasks').scrollTop = top;
  $('tasks').hidden = !tasks.length;
  $('empty').hidden = tasks.length > 0;
  $('empty').textContent = data.tasks ? 'Nothing planned for today' : 'Open Onedesk to see your tasks here';
  $('next').hidden = !data.next;
  if (data.next) {
    $('next').title = data.next.title;
    $('next-title').textContent = data.next.title;
    $('next-when').textContent = when(data.next.at);
  }
}

window.small.onData((next) => {
  data = next;
  // Once the page's list has it as done, or has moved it on, its own word counts.
  for (const id of ticked) if (!next.tasks?.some((t) => t.id === id && !t.done)) ticked.delete(id);
  draw();
});
$('open').onclick = () => window.small.act(null, 'open');
$('close').onclick = () => window.small.act(null, 'close');
$('next').onclick = () => window.small.act(data.next.id, 'open');
setInterval(draw, 30000);
window.small.ready();
