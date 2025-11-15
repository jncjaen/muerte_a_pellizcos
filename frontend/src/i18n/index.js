import { es } from './es.js';

const dicts = { es };
let currentLang = 'es';

export function setLang(lang) { if (dicts[lang]) currentLang = lang; }

export function t(key, ...args) {
  const dict = dicts[currentLang] || es;
  const val = key.split('.').reduce((o,k)=> (o && o[k] !== undefined ? o[k] : undefined), dict);
  if (typeof val === 'function') return val(...args);
  return val !== undefined ? val : key;
}

export function translateState(state) {
  const dict = dicts[currentLang] || es;
  return dict.states?.[state] || state;
}
