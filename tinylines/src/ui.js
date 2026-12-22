// The UI's components, each defined once (its class in index.html): a tab group, one choice among several in a joined
// frame; an action button, one click does it, greyed with its reason in its tooltip.

// (a click never leaves the keyboard's focus on a control: Space stays the game's)
addEventListener('mousedown', (e) => { if (e.target.closest?.('button')) e.preventDefault(); });

// an element: its class, its text, its parent
export function el(parent, tag, cls = '', text = '') {
  const e = document.createElement(tag);
  e.className = cls; e.textContent = text;
  parent?.appendChild(e);
  return e;
}

// a tab group: items { value, label, title }; onChange(value) on a click on another tab
export function tabs(parent, items, value, onChange) {
  const box = el(parent, 'div', 'tabs');
  const set = (v) => { value = v; [...box.children].forEach((b, k) => b.classList.toggle('on', items[k].value === v)); };
  for (const it of items) {
    const b = el(box, 'button', 'tab', it.label);
    b.title = it.title;
    b.onclick = () => { if (it.value !== value) { set(it.value); onChange(it.value); } };
  }
  set(value);
  return { set, el: box, get value() { return value; } };
}

// an action button; why: greyed, for that reason
export function button(parent, label, title, onClick, why = '') {
  const b = el(parent, 'button', 'btn', label);
  b.title = why || title; b.disabled = !!why; b.onclick = onClick;
  return b;
}
