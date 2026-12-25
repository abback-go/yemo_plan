// OWNER: hud. Tiny DOM helpers with write-caching so per-frame HUD updates
// only touch the DOM when a value actually changes.

export const SVGNS = 'http://www.w3.org/2000/svg';

export function el(tag, cls, parent, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}

export function svg(tag, attrs, parent) {
  const n = document.createElementNS(SVGNS, tag);
  if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
}

/** <svg> root with a viewBox and inner markup (static icon art). */
export function svgIcon(viewBox, inner, cls, parent) {
  const n = svg('svg', { viewBox, class: cls || '', 'aria-hidden': 'true' }, parent);
  n.innerHTML = inner;
  return n;
}

/** Cached style write. `prop` is a camelCase style property or a --custom-prop. */
export function css(node, prop, value) {
  const k = '__s_' + prop;
  if (node[k] === value) return;
  node[k] = value;
  if (prop.charCodeAt(0) === 45) node.style.setProperty(prop, value);
  else node.style[prop] = value;
}

export function txt(node, s) {
  if (node.__t === s) return;
  node.__t = s;
  node.textContent = s;
}

export function attr(node, name, v) {
  const k = '__a_' + name;
  if (node[k] === v) return;
  node[k] = v;
  node.setAttribute(name, v);
}

export function show(node, on) { css(node, 'display', on ? '' : 'none'); }

/** Opacity with display:none at 0 (keeps hidden nodes out of layout/paint). */
export function fade(node, a) {
  const v = a <= 0.002 ? 0 : a >= 0.998 ? 1 : Math.round(a * 1000) / 1000;
  css(node, 'display', v === 0 ? 'none' : '');
  css(node, 'opacity', String(v));
}

/** Key cap element ("[F]" style hint). */
export function keycap(label, parent, cls = '') {
  return el('span', 'wh-key' + (cls ? ' ' + cls : ''), parent, label);
}

/** Round to 0.01 for stable transform strings. */
export const r2 = (x) => Math.round(x * 100) / 100;
