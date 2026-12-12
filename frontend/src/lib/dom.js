/**
 * Safe DOM construction helpers (text-only insertion by default to prevent XSS).
 */

function appendItem(parent, child) {
  if (child === null || child === undefined || typeof child === 'boolean') return;
  if (Array.isArray(child)) {
    for (const item of child) appendItem(parent, item);
    return;
  }
  if (child instanceof Node) {
    parent.appendChild(child);
    return;
  }
  if (typeof child === 'object' && child.root instanceof Node) {
    parent.appendChild(child.root);
    return;
  }
  parent.appendChild(document.createTextNode(String(child)));
}

/**
 * Create a DOM element with attributes/listeners and safe children.
 * @param {string} tag
 * @param {Record<string, any>} [attrs]
 * @param {...any} children
 */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);

  if (attrs) {
    for (const [key, val] of Object.entries(attrs)) {
      if (val === undefined || val === null || val === false) continue;

      if (key === 'className') {
        node.className = String(val);
      } else if (key === 'style') {
        if (typeof val === 'string') {
          node.style.cssText = val;
        } else if (typeof val === 'object') {
          Object.assign(node.style, val);
        }
      } else if (key === 'dataset' && typeof val === 'object') {
        for (const [dKey, dVal] of Object.entries(val)) {
          if (dVal !== undefined && dVal !== null) node.dataset[dKey] = String(dVal);
        }
      } else if (key.startsWith('on') && typeof val === 'function') {
        const eventName = key.slice(2).toLowerCase();
        node.addEventListener(eventName, val);
      } else if (key === 'htmlFor') {
        node.htmlFor = String(val);
      } else if (key === 'value' || key === 'checked' || key === 'selected' || key === 'disabled' || key === 'hidden') {
        node[key] = val;
      } else if (key === 'autofocus' || key === 'autoFocus') {
        if (val) node.autofocus = true;
      } else if (val === true) {
        node.setAttribute(key, '');
      } else {
        node.setAttribute(key, String(val));
      }
    }
  }

  for (const child of children) {
    appendItem(node, child);
  }

  return node;
}

export function clear(node) {
  node.replaceChildren();
}

export function setChildren(node, ...children) {
  const frag = document.createDocumentFragment();
  for (const child of children) {
    appendItem(frag, child);
  }
  node.replaceChildren(frag);
}

export function setText(node, value) {
  node.textContent = value === null || value === undefined ? '' : String(value);
}

let uidCounter = 0;
export function nextId(prefix = 'dc') {
  uidCounter += 1;
  return `${prefix}-${uidCounter}`;
}
