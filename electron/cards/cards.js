// Draws the reminder cards that electron/cards.cjs sends. window.cards is electron/cards/preload.cjs.
const list = document.getElementById('cards');
const shown = new Map();
const PRIORITY = { high: 'High priority', medium: 'Medium priority', low: 'Low priority' };

const make = (tag, className, text) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
};

function cross() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  path.setAttribute('d', 'M18 6 6 18M6 6l12 12');
  svg.append(path);
  return svg;
}

/** The time, with the day when the card is from another day. */
function when(iso) {
  const at = new Date(iso);
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const today = at.toDateString() === new Date().toDateString();
  return today ? time : `${at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`;
}

function draw(card) {
  const li = make('li', 'card');
  if (PRIORITY[card.priority]) li.dataset.priority = card.priority;

  const top = make('div', 'top');
  const logo = make('img');
  logo.src = 'icon.png';
  logo.alt = '';
  const close = make('button', 'close');
  close.type = 'button';
  close.setAttribute('aria-label', card.alarm ? 'Stop and close' : 'Close');
  close.append(cross());
  close.onclick = () => window.cards.act(card.key, 'close');
  top.append(logo, make('span', '', card.label ? `Daybook · ${card.label}` : 'Daybook'), make('span', 'when', when(card.at)), close);

  const details = make('p', 'details');
  if (PRIORITY[card.priority]) details.append(make('span', 'priority', PRIORITY[card.priority]));
  if (card.body) details.append(`${details.childNodes.length ? ' · ' : ''}${card.body}`);

  const actions = make('div', 'actions');
  const button = (action, label, primary) => {
    const b = make('button', primary ? 'primary' : '', label);
    b.type = 'button';
    b.onclick = () => window.cards.act(card.key, action);
    actions.append(b);
  };
  if (card.taskId) {
    button('done', 'Done', true);
    if (card.kind !== 'deadline') button('snooze', 'Snooze 10 min');
    button('open', 'Open');
    if (card.alarm) button('close', 'Stop');
  } else button('open', 'Open Daybook', true);

  li.append(top, make('h1', '', card.title), details, actions);
  return li;
}

const measure = () => window.cards.size(list.childElementCount ? Math.ceil(list.getBoundingClientRect().height) : 0);

const ring = new Audio();
ring.loop = true;
let ringing = null;

window.cards.onState(({ cards, theme, sound }) => {
  document.documentElement.dataset.theme = theme;
  const keys = new Set(cards.map((c) => `${c.key}@${c.at}`));
  for (const [key, li] of shown) {
    if (keys.has(key)) continue;
    li.remove();
    shown.delete(key);
  }
  for (const card of cards) {
    const key = `${card.key}@${card.at}`;
    if (shown.has(key)) continue;
    const li = draw(card);
    shown.set(key, li);
    list.append(li);
  }
  measure();

  if (sound !== ringing) {
    ringing = sound;
    ring.pause();
    if (sound) {
      ring.src = sound;
      ring.play().catch(() => {});
    }
  }
});
window.cards.onChime(() => new Audio('chime.wav').play().catch(() => {}));
document.fonts.ready.then(measure);
document.fonts.onloadingdone = measure;
window.cards.ready();
