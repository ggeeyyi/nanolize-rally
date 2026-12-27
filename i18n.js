// The page in two languages. It is written in English; Simplified Chinese is laid over it in place: the text of a
// node or a label is exchanged and nothing is rebuilt, so the players, the dividers and every panel keep their state.
// While Chinese is shown, whatever a script writes afterwards is exchanged as it arrives. English is the default;
// the choice is kept, and `?lang=zh-CN` opens the page in Chinese.
import {ZH, RULES, TITLE} from './zh.js?v=3';

const KEY = 'rally-lang', ATTRS = ['aria-label', 'title', 'alt', 'aria-valuetext'], WITH = ATTRS.map(a => `[${a}]`).join(',');
const html = document.documentElement, english = document.title;
const pick = v => /^zh\b/i.test(v || '') ? 'zh-CN' : /^en\b/i.test(v || '') ? 'en' : null;
const listeners = [];
let lang = 'en';

/** Whether the page is in Chinese now. */
export const zh = () => lang === 'zh-CN';
/** A piece of the page's English in the language shown; for text a script draws itself, on a canvas. */
export const tr = s => zh() ? say(s) ?? s : s;
/** Call `fn` after the language has changed. */
export const onLang = fn => { listeners.push(fn); };

function say(s) {
  const k = s.replace(/\s+/g, ' ').trim();
  if (!k) return null;
  const hit = ZH.get(k);
  if (hit !== undefined) return hit;
  for (const [re, to] of RULES) { const m = re.exec(k); if (m) return to(m, say); }
  return null;
}

// What has been exchanged, so that it can be put back: a text node's own writing, and an element's labels.
const texts = new WeakMap(), labels = new WeakMap(), titles = new WeakMap();
function text(node) {
  const p = node.parentNode;
  if (!p || p.nodeName === 'SCRIPT' || p.nodeName === 'STYLE') return;
  const now = node.data, was = texts.get(node);
  if (was && was.zh === now) return;                       // this page's own writing coming back
  const cn = /[A-Za-z]/.test(now) ? say(now) : null;
  if (cn === null) { if (was) texts.delete(node); return; }
  const out = /^\s*/.exec(now)[0] + cn + /\s*$/.exec(now)[0];
  texts.set(node, {en: now, zh: out});
  node.data = out;
}
function label(el, name) {
  const now = el.getAttribute(name);
  if (now === null) return;
  let all = labels.get(el);
  const was = all?.[name];
  if (was && was.zh === now) return;
  const cn = /[A-Za-z]/.test(now) ? say(now) : null;
  if (cn === null) { if (was) delete all[name]; return; }
  if (!all) labels.set(el, all = {});
  all[name] = {en: now, zh: cn};
  el.setAttribute(name, cn);
}
function over(root) {
  if (root.nodeType === 3) return text(root);
  if (root.nodeType !== 1) return;
  for (const el of [root, ...root.querySelectorAll(WITH)]) for (const a of ATTRS) if (el.hasAttribute(a)) label(el, a);
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) text(n);
}
function back(root) {
  for (const el of root.querySelectorAll(WITH)) {
    const all = labels.get(el);
    if (!all) continue;
    for (const a in all) if (el.getAttribute(a) === all[a].zh) el.setAttribute(a, all[a].en);
    labels.delete(el);
  }
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const was = texts.get(n);
    if (!was) continue;
    if (n.data === was.zh) n.data = was.en;
    texts.delete(n);
  }
}
// A heading whose words change places between the languages carries its Chinese with it, in `data-zh`.
function headings(on) {
  for (const el of document.querySelectorAll('[data-zh]')) {
    if (on) { if (!titles.has(el)) titles.set(el, el.innerHTML); el.innerHTML = el.dataset.zh; }
    else if (titles.has(el)) el.innerHTML = titles.get(el);
  }
}
const watch = new MutationObserver(list => {
  for (const m of list) {
    if (m.type === 'characterData') text(m.target);
    else if (m.type === 'attributes') label(m.target, m.attributeName);
    else for (const n of m.addedNodes) over(n);
  }
});

// One action, labelled with the language that will open.
const toggle = document.getElementById('language');
const code = toggle.querySelector('span');
function show(next, keep) {
  const turned = next !== lang;
  lang = next;
  html.lang = lang;
  code.textContent = zh() ? 'EN' : 'CN';
  toggle.title = zh() ? 'Switch to English' : '切换到简体中文';
  toggle.setAttribute('aria-label', zh() ? 'EN · 切换到英语' : 'CN · Switch to Simplified Chinese');
  if (turned) {
    if (zh()) {
      headings(true); over(document.body);
      document.title = TITLE;
      watch.observe(document.body, {subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS});
    } else {
      watch.disconnect(); watch.takeRecords();
      headings(false); back(document.body);
      document.title = english;
    }
  }
  if (keep) {
    try { localStorage.setItem(KEY, lang); } catch { /* storage may be closed; the choice then lasts for this visit */ }
    const u = new URL(location.href);
    if (zh()) u.searchParams.set('lang', 'zh-CN'); else u.searchParams.delete('lang');
    history.replaceState(history.state, '', u);
  }
  if (turned) for (const fn of listeners) fn(lang);
}
toggle.addEventListener('click', () => show(zh() ? 'en' : 'zh-CN', true));

let kept = null;
try { kept = localStorage.getItem(KEY); } catch { /* storage may be closed */ }
const asked = pick(new URLSearchParams(location.search).get('lang'));
show(asked || pick(kept) || 'en', !!asked);
