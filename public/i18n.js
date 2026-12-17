// Interface language. The Chinese templates stay the source; in English mode every
// rendered UI string is swapped through the dictionary in i18n-en.js before paint.
// User content (drafts, typed fields, exports) is never machine-translated.
import { EN, PATTERNS } from './i18n-en.js';

const KEY = 'design-evals.lang';
const CJK = /[㐀-鿿！-～]/;
const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
const SKIP = 'textarea,script,style,.prose,#print-output,[data-i18n-skip]';

function detect() {
  const query = new URLSearchParams(location.search).get('lang');
  if (query === 'en' || query === 'zh') { try { localStorage.setItem(KEY, query); } catch {} return query; }
  try { const saved = localStorage.getItem(KEY); if (saved === 'en' || saved === 'zh') return saved; } catch {}
  const preferred = navigator.languages?.[0] || navigator.language || 'zh';
  return /^zh\b/i.test(preferred) ? 'zh' : 'en';
}

export const lang = typeof location === 'undefined' ? 'zh' : detect();
export const locale = lang === 'en' ? 'en-GB' : 'zh-CN';

function lookup(core) {
  if (Object.hasOwn(EN, core)) return EN[core];
  for (const [pattern, replace] of PATTERNS) {
    const match = core.match(pattern);
    if (match) return typeof replace === 'function' ? replace(...match.slice(1)) : core.replace(pattern, replace);
  }
  // Lists such as review blockers are joined with " · ": translate them part by part.
  if (core.includes(' · ')) {
    const parts = core.split(' · ').map(part => (CJK.test(part) ? lookup(part) : part));
    if (parts.every(part => part != null)) return parts.join(' · ');
  }
  return null;
}

// Translate one UI string in English mode; unknown strings come back unchanged.
export function t(value) {
  if (lang !== 'en' || typeof value !== 'string' || !CJK.test(value)) return value;
  const [, before, core, after] = value.match(/^(\s*)([\s\S]*?)(\s*)$/);
  const result = lookup(core);
  return result == null ? value : before + result + after;
}

function translateAttributes(element) {
  for (const name of ATTRS) {
    if (!element.hasAttribute(name)) continue;
    const value = element.getAttribute(name), next = t(value);
    if (next !== value) element.setAttribute(name, next);
  }
}

function translate(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    if (!node.parentElement || node.parentElement.closest(SKIP)) return;
    const next = t(node.nodeValue);
    if (next !== node.nodeValue) node.nodeValue = next;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE || node.matches(SKIP) || node.parentElement?.closest(SKIP)) return;
  translateAttributes(node);
  for (const child of node.childNodes) translate(child);
}

export function setLang(next) {
  try { localStorage.setItem(KEY, next); } catch {}
  const url = new URL(location.href); url.searchParams.delete('lang');
  location.replace(url.href);
}

export function startI18n() {
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  if (lang !== 'en') return;
  document.title = t(document.title);
  const description = document.querySelector('meta[name="description"]');
  if (description) description.content = t(description.content);
  translate(document.body);
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'childList') record.addedNodes.forEach(translate);
      else if (record.type === 'characterData') translate(record.target);
      else if (record.target.nodeType === Node.ELEMENT_NODE && !record.target.closest(SKIP)) translateAttributes(record.target);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
