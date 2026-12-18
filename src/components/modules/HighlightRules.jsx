import { useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button, IconButton } from '../ui/Button';
import { Select } from '../ui/Select';
import { cssFor } from '../../utils/cellStyle';
import { describeRule, newRule, RULE_LOOKS, RULE_OPS } from '../../utils/highlightRules';

/** The menu's groups of conditions, as Excel's Highlight Cells Rules and Top/Bottom Rules. */
export const RULE_MENU = [
  ['gt', 'lt', 'between', 'eq', 'ne'],
  ['contains', 'notContains', 'starts', 'empty', 'notEmpty'],
  ['past', 'today', 'future'],
  ['duplicate', 'unique', 'top', 'bottom', 'aboveAvg', 'belowAvg'],
];

function Swatch({ look }) {
  return (
    <span className="rule-swatch" style={cssFor(RULE_LOOKS[look]?.style || {})}>
      AaBb
    </span>
  );
}

/** New or edit one rule: which column, the condition, its values, the look, and whether the whole row is coloured. */
export function RuleDialog({ table, rule, onSave, onClose }) {
  const [r, setR] = useState(rule);
  const op = RULE_OPS[r.op];
  const set = (patch) => setR((x) => ({ ...x, ...patch }));
  const ok = r.cols.length > 0 && (op.args < 1 || String(r.a).trim()) && (op.args < 2 || String(r.b).trim());
  return (
    <Modal
      title={rule.cols.length && (table.rules || []).some((x) => x.id === rule.id) ? 'Edit highlight rule' : 'New highlight rule'}
      onRequestClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!ok} onClick={() => onSave(r)}>
            Save
          </Button>
        </>
      }
    >
      <div className="rule-form">
        <label className="rule-form__field">
          <span>Column</span>
          <Select
            aria-label="Column"
            value={r.cols[0] || ''}
            options={table.columns.map((c) => ({ value: c.id, label: c.name }))}
            onChange={(v) => set({ cols: [v] })}
          />
        </label>
        <label className="rule-form__field">
          <span>Colour the cells that are</span>
          <Select aria-label="Condition" value={r.op} options={Object.entries(RULE_OPS).map(([value, o]) => ({ value, label: o.label.replace('…', '') }))} onChange={(v) => set({ op: v, a: RULE_OPS[v].count && !r.a ? '10' : r.a })} />
        </label>
        {op.args >= 1 && (
          <div className="rule-form__values">
            <input
              className="input"
              data-autofocus
              aria-label={op.count ? 'How many' : 'Value'}
              inputMode={op.count ? 'numeric' : undefined}
              placeholder={op.count ? '10' : 'Value'}
              value={r.a}
              onChange={(e) => set({ a: e.target.value })}
            />
            {op.args === 2 && (
              <>
                <span>and</span>
                <input className="input" aria-label="Second value" placeholder="Value" value={r.b} onChange={(e) => set({ b: e.target.value })} />
              </>
            )}
          </div>
        )}
        <label className="rule-form__field">
          <span>with</span>
          <Select aria-label="Look" value={r.look} options={Object.entries(RULE_LOOKS).map(([value, l]) => ({ value, label: l.label }))} onChange={(v) => set({ look: v })} />
        </label>
        <label className="rule-form__check">
          <input type="checkbox" checked={!!r.row} onChange={(e) => set({ row: e.target.checked })} />
          <span>Colour the whole row</span>
        </label>
        <div className="rule-form__preview">
          <span>Preview</span>
          <Swatch look={r.look} />
        </div>
      </div>
    </Modal>
  );
}

/** Manage rules: every rule of the table in order (the first wins), to edit, move or delete. */
export function ManageRules({ table, onChange, onEdit, onNew, onClose }) {
  const rules = table.rules || [];
  const move = (i, by) => {
    const next = [...rules];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  return (
    <Modal
      title="Highlight rules"
      onRequestClose={onClose}
      footer={
        <>
          <Button icon={Plus} onClick={onNew}>
            New rule
          </Button>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      {rules.length ? (
        <ol className="rule-list">
          {rules.map((rule, i) => (
            <li key={rule.id} className="rule-list__item">
              <Swatch look={rule.look} />
              <span className="rule-list__text">
                {describeRule(rule, table)}
                {rule.row && <em> · whole row</em>}
              </span>
              <IconButton tip size={15} icon={ArrowUp} label="Move up (wins over the ones below)" disabled={i === 0} onClick={() => move(i, -1)} />
              <IconButton tip size={15} icon={ArrowDown} label="Move down" disabled={i === rules.length - 1} onClick={() => move(i, 1)} />
              <IconButton tip size={15} icon={Pencil} label="Edit rule" onClick={() => onEdit(rule)} />
              <IconButton tip size={15} icon={Trash2} label="Delete rule" onClick={() => onChange(rules.filter((x) => x.id !== rule.id))} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="rule-list__none">No rules yet. A rule colours the cells that meet it, and keeps doing so as they change.</p>
      )}
    </Modal>
  );
}

export { newRule };
