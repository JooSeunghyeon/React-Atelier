const ALLOWED_TAGS = new Set(['b', 'i', 'em', 'strong', 'p', 'br', 'ul', 'ol', 'li', 'a']);
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const EVENT_ATTR_PATTERN = /^on/i;

export function sanitizeHtml(html) {
  if (typeof html !== 'string') {
    return '';
  }
  if (typeof DOMParser === 'undefined' || typeof document === 'undefined') {
    return '';
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const template = document.createElement('template');
  template.innerHTML = '';
  const sanitized = sanitizeNode(doc.body);
  if (sanitized) {
    template.content.appendChild(sanitized);
  }
  return template.innerHTML;
}

function sanitizeNode(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    return document.createTextNode(node.textContent);
  }
  if (node.nodeType === Node.ELEMENT_NODE) {
    const tagName = node.tagName.toLowerCase();
    if (!ALLOWED_TAGS.has(tagName)) {
      const fragment = document.createDocumentFragment();
      for (const child of Array.from(node.childNodes)) {
        const sanitizedChild = sanitizeNode(child);
        if (sanitizedChild) {
          fragment.appendChild(sanitizedChild);
        }
      }
      return fragment;
    }
    const element = document.createElement(tagName);
    if (tagName === 'a') {
      const href = node.getAttribute('href');
      if (href) {
        const trimmed = href.trim();
        try {
          const url = new URL(trimmed, 'http://dummy');
          if (ALLOWED_PROTOCOLS.has(url.protocol)) {
            element.setAttribute('href', trimmed);
          }
        } catch (e) {
        }
      }
    }
    for (const child of Array.from(node.childNodes)) {
      const sanitizedChild = sanitizeNode(child);
      if (sanitizedChild) {
        element.appendChild(sanitizedChild);
      }
    }
    return element;
  }
  return null;
}
