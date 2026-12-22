// The page texts are in text/<code>.json. English fills any gap.
export const LANGS = { en: 'English', fr: 'Français', it: 'Italiano', de: 'Deutsch', es: 'Español', ru: 'Русский', pl: 'Polski', cs: 'Čeština', tr: 'Türkçe', zh: '简体中文', ja: '日本語', pt: 'Português', uk: 'Українська', sr: 'Srpski', hu: 'Magyar', ko: '한국어', be: 'Беларуская', ro: 'Română', 'zh-tw': '繁體中文', 'zh-hk': '繁體中文 (HK)', vi: 'Tiếng Việt' };
const CODE = { saves: 'Saves', blk: 'global.blk', bak: 'global.blk.bak-…' };

const load = (c) => fetch(`text/${c}.json`).then((r) => r.json()).catch(() => ({}));
let base = null, text = {}, wanted;

/** The text for a key, with values such as {n} put in. A key without a text is returned as it is. */
export const T = (k, v = {}) => (Object.hasOwn(text, k) ? text[k] : k).replace(/\{(\w+)\}/g, (m, x) => v[x] ?? CODE[x] ?? m);

/** The same text as nodes, with file and folder names as code. */
export function nodes(k) {
  return (text[k] ?? k).split(/(\{\w+\})/).filter(Boolean).map((part) => {
    const name = CODE[part.slice(1, -1)];
    return part[0] === '{' && name ? Object.assign(document.createElement('code'), { textContent: name }) : part;
  });
}

export async function setLang(c) {
  wanted = c;
  base ??= await load('en');
  const own = c === 'en' ? {} : await load(c);
  if (wanted !== c) return false;
  text = { ...base, ...own };
  document.documentElement.lang = c;
  for (const n of document.querySelectorAll('[data-t]')) n.replaceChildren(...nodes(n.dataset.t));
  for (const n of document.querySelectorAll('[data-label]')) { n.ariaLabel = T(n.dataset.label); if ('placeholder' in n) n.placeholder = T(n.dataset.label); }
  return true;
}

export function firstLang() {
  let saved;
  try { saved = localStorage.getItem('lang'); } catch { /* storage is blocked */ }
  if (LANGS[saved]) return saved;
  const guess = (navigator.language || 'en').toLowerCase(), short = guess.split('-')[0];
  return LANGS[guess] ? guess : LANGS[short] ? short : 'en';
}
