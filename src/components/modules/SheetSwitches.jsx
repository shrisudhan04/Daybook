import { Field } from '../ui/Field';
import { cx, plural } from '../../utils/cx';

/** Switches to choose which sheets of a file become tables. */
export function SheetSwitches({ file, value, onChange }) {
  return (
    <Field label="Sheets to link">
      <ul className="excel-sheets">
        {file.sheets.map((s) => {
          const on = value.includes(s.name);
          const flip = () => onChange(on ? value.filter((n) => n !== s.name) : file.sheets.map((x) => x.name).filter((n) => n === s.name || value.includes(n)));
          return (
            <li key={s.name} className={cx('excel-sheets__row', !on && 'is-off')}>
              <span className="excel-sheets__name">
                {s.name}
                <span className="excel-sheets__facts"> · {plural(s.found.lines.filter((l) => !('section' in l)).length, 'row')}</span>
              </span>
              <button type="button" role="switch" className="switch" aria-checked={on} aria-label={`Link ${s.name}`} onClick={flip}>
                <span className="switch__thumb" />
              </button>
            </li>
          );
        })}
      </ul>
    </Field>
  );
}
