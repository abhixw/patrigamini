import { CLASS_TYPES } from './format';

// The journey planner's settings <-> the results page URL. Values in a URL can be anything, so
// each one is checked and falls back to its default; defaults are left out of the URL.
const DEFAULTS = {
  classType: 'SL',
  passengers: 1,
  changes: 2,
  wait: 6, // hours, per change
  budget: null, // rupees per passenger
  soldOut: false,
  sort: 'recommended',
};

const PARAM_NAMES = { classType: 'class', soldOut: 'soldout' };
const paramName = (option) => PARAM_NAMES[option] || option;

const integerIn = (text, min, max, fallback) => {
  const value = Number(text);
  return text && Number.isInteger(value) && value >= min && value <= max ? value : fallback;
};

export const optionsFromParams = (params) => ({
  classType: CLASS_TYPES.includes(params.get('class')) ? params.get('class') : DEFAULTS.classType,
  passengers: integerIn(params.get('passengers'), 1, 6, DEFAULTS.passengers),
  changes: integerIn(params.get('changes'), 0, 3, DEFAULTS.changes),
  wait: integerIn(params.get('wait'), 1, 24, DEFAULTS.wait),
  budget: integerIn(params.get('budget'), 1, 1000000, DEFAULTS.budget),
  soldOut: params.get('soldout') === '1',
  sort: params.get('sort') || DEFAULTS.sort,
});

// The URL parameters after changing some settings.
export const withOptions = (params, patch) => {
  const next = new URLSearchParams(params);
  Object.entries(patch).forEach(([option, value]) => {
    if (value === DEFAULTS[option] || value === null) next.delete(paramName(option));
    else next.set(paramName(option), value === true ? '1' : String(value));
  });
  return next;
};
