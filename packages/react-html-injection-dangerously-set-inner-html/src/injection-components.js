process.env.NODE_ENV = 'development';

import { createElement } from 'react';
import { sanitizeHtml } from './sanitize.js';

export function DesignATextChild({ userHtml }) {
  return createElement('div', { 'data-design': 'A' }, userHtml);
}

export function DesignBRawInjection({ userHtml }) {
  return createElement('div', {
    'data-design': 'B',
    dangerouslySetInnerHTML: { __html: userHtml }
  });
}

export function DesignCSanitized({ userHtml }) {
  const sanitized = sanitizeHtml(userHtml);
  return createElement('div', {
    'data-design': 'C',
    dangerouslySetInnerHTML: { __html: sanitized }
  });
}

export function DesignDStructured({ items }) {
  return createElement('div', { 'data-design': 'D' },
    items.map((item, index) => {
      if (item.type === 'text') {
        return createElement('span', { key: index }, item.text);
      }
      if (item.type === 'bold') {
        return createElement('b', { key: index }, item.text);
      }
      if (item.type === 'link') {
        let href = item.href;
        try {
          const url = new URL(href, 'http://dummy');
          if (url.protocol !== 'http:' && url.protocol !== 'https:' && url.protocol !== 'mailto:') {
            href = '#';
          }
        } catch (e) {
          href = '#';
        }
        return createElement('a', { key: index, href }, item.text);
      }
      return null;
    })
  );
}

export function HrefTestComponent({ href }) {
  return createElement('a', { href, 'data-test': 'href' }, 'link');
}

export function ConflictTestComponent({ html }) {
  return createElement('div', {
    dangerouslySetInnerHTML: { __html: html },
    children: 'child text'
  });
}

export function NullHtmlTestComponent({ html }) {
  return createElement('div', {
    dangerouslySetInnerHTML: { __html: html }
  });
}

export function SameHtmlRerender({ html, renderKey }) {
  return createElement('div', {
    key: renderKey,
    'data-render-key': renderKey,
    dangerouslySetInnerHTML: { __html: html }
  });
}
