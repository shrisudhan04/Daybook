/**
 * A menu item's icon on a small tinted tile, in the ribbon's colours, so dropdowns read at a glance.
 * The colour follows what the item does (delete red, export green, import blue, share violet…), so the same kind of
 * action has the same colour in every menu.
 */
const RULES = [
  ['red', /delete|remove|trash|clear(?! filters?$)|discard/i],
  ['green', /export|download|save|copy|duplicate|add|new|insert/i],
  ['blue', /import|upload|open|show|view|full screen|spreadsheet|go to/i],
  ['violet', /share|send|link|picture|image/i],
  ['orange', /rename|edit|pencil|columns|status|format|colour|color/i],
  ['teal', /move|sort|filter|order|up$|down$|left|right|shift/i],
  ['pink', /pin|categor|tag|mark/i],
];

export function toneFor(label = '', danger = false) {
  if (danger) return 'red';
  for (const [tone, re] of RULES) if (re.test(label)) return tone;
  return 'grey';
}

export function MenuIcon({ icon: Icon, label, danger, tone, size = 14 }) {
  if (!Icon) return null;
  return (
    <span className={`menu-ico menu-ico--${tone || toneFor(label, danger)}`} aria-hidden>
      <Icon size={size} />
    </span>
  );
}
