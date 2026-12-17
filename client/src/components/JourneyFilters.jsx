import { useState } from 'react';
import { CLASS_LABELS, CLASS_TYPES } from '../utils/format';

const PASSENGER_OPTIONS = [1, 2, 3, 4, 5, 6];
const CHANGE_OPTIONS = [
  [0, 'Direct only'],
  [1, 'Up to 1'],
  [2, 'Up to 2'],
  [3, 'Up to 3'],
];
const WAIT_OPTIONS = [1, 2, 4, 6, 12, 24];
const MAX_BUDGET = 1000000;

// The journey planner's settings. They live in the URL (so a search can be shared or
// bookmarked); every change calls onChange with the changed setting.
export default function JourneyFilters({ options, onChange }) {
  // The budget is applied when the field is left or Enter is pressed, not on every keystroke.
  const [budget, setBudget] = useState(options.budget ? String(options.budget) : '');
  const applyBudget = () => {
    const value = Math.min(Math.round(Number(budget)), MAX_BUDGET);
    const next = value > 0 ? value : null;
    setBudget(next ? String(next) : '');
    if (next !== options.budget) onChange({ budget: next });
  };
  // A wait that came from AI search or a link may not be one of the standard choices.
  const waitOptions = [...new Set([...WAIT_OPTIONS, options.wait])].sort((a, b) => a - b);

  return (
    <div className="journey-filters" role="group" aria-label="Journey settings">
      <label className="field">
        <span>Class</span>
        <select value={options.classType} onChange={(e) => onChange({ classType: e.target.value })}>
          {CLASS_TYPES.map((type) => (
            <option key={type} value={type}>
              {CLASS_LABELS[type]}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Passengers</span>
        <select value={options.passengers} onChange={(e) => onChange({ passengers: Number(e.target.value) })}>
          {PASSENGER_OPTIONS.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Changes</span>
        <select value={options.changes} onChange={(e) => onChange({ changes: Number(e.target.value) })}>
          {CHANGE_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Longest wait</span>
        <select value={options.wait} onChange={(e) => onChange({ wait: Number(e.target.value) })}>
          {waitOptions.map((hours) => (
            <option key={hours} value={hours}>
              {hours} h
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Budget per passenger</span>
        <input
          type="number"
          inputMode="numeric"
          min="1"
          placeholder="Any"
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
          onBlur={applyBudget}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              applyBudget();
            }
          }}
        />
      </label>
      <label className="checkbox-inline">
        <input
          type="checkbox"
          checked={options.soldOut}
          onChange={(e) => onChange({ soldOut: e.target.checked })}
        />
        Show sold-out journeys
      </label>
    </div>
  );
}
