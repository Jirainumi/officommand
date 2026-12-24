import { useId } from 'react';
import controls from './controls.module.css';

interface Props<Value extends string> {
  legend: string;
  /** Set when the legend is written next to the control. */
  legendShown?: boolean;
  value: Value;
  options: readonly (readonly [value: Value, label: string])[];
  onChange: (value: Value) => void;
}

/** Radio buttons underneath, so arrow keys and screen readers work without any code. */
export function Segmented<Value extends string>(props: Props<Value>) {
  const { legend, legendShown, value, options, onChange } = props;
  const name = useId();
  return (
    <fieldset>
      <legend className={legendShown ? undefined : controls.unseen}>{legend}</legend>
      <div className={controls.segmented}>
        {options.map(([option, label]) => (
          <label key={option}>
            <input
              type="radio"
              name={name}
              checked={option === value}
              onChange={() => onChange(option)}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
