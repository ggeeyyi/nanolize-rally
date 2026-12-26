// A chapter's picture can take the whole window. Its rig (heading, stage and rail) is laid over the page, and the
// chapter's first rows of choices are lent to it for as long as it is large, so the picture can still be steered.
const html = document.documentElement;
const portrait = matchMedia('(orientation: portrait)');
let big = null;

function icon(b, on) {
  b.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><use href="#${on ? 'shrink' : 'expand'}"/></svg>`;
  b.title = on ? 'Back to the page' : 'Enlarge the picture';
  b.setAttribute('aria-label', b.title); b.setAttribute('aria-pressed', String(on));
}

function shrink() {
  if (!big) return;
  const { rig, hold, dock, lent, button } = big;
  big = null;
  for (const { node, mark } of lent) mark.replaceWith(node);          // every row goes back where it stood
  dock.remove(); hold.remove();
  rig.classList.remove('is-big'); html.classList.remove('is-zoomed');
  icon(button, false);
  button.focus({ preventScroll: true });
}

function enlarge(button) {
  const rig = button.closest('.rig'), chapter = rig.closest('.chapter');
  const hold = document.createElement('div'), dock = document.createElement('div'), lent = [];
  hold.className = 'rig-hold'; hold.style.height = `${rig.offsetHeight}px`;                // the page keeps its length
  dock.className = 'dock';
  for (const node of chapter.querySelectorAll('[data-dock]')) {
    if (!node.offsetParent) continue;                                 // a row of the chapter's other stage
    const mark = document.createComment('lent to the picture'), group = document.createElement('div');
    const head = node.closest('.knob')?.querySelector('h3'), name = head?.firstChild?.textContent.trim();
    group.className = 'dock-group';
    if (name) { const s = document.createElement('span'); s.className = 'dock-name'; s.textContent = name; group.append(s); }
    node.replaceWith(mark); group.append(node); dock.append(group);
    lent.push({ node, mark });
  }
  rig.before(hold); rig.append(dock);
  rig.classList.add('is-big'); html.classList.add('is-zoomed');
  icon(button, true);
  big = { rig, hold, dock, lent, button };
}

for (const b of document.querySelectorAll('.zoom')) icon(b, false);
document.addEventListener('click', e => {
  const b = e.target.closest?.('.zoom');
  if (!b) return;
  const same = big && big.button === b;
  shrink();
  if (!same) enlarge(b);
});
// Escape leaves the large picture first; what a stage does with Escape waits for the next press.
document.addEventListener('keydown', e => {
  if (!big || e.key !== 'Escape') return;
  e.stopPropagation(); e.preventDefault(); shrink();
}, true);
portrait.addEventListener('change', () => { if (portrait.matches) shrink(); });
