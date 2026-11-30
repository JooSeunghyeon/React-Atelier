process.env.NODE_ENV = 'development';

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createElement } from 'react';
import { setupTestEnvironment } from './test-helpers.js';
import {
  DesignATextChild,
  DesignBRawInjection,
  DesignCSanitized,
  DesignDStructured,
} from './injection-components.js';

setupTestEnvironment();

async function demo() {
  console.log('\n╔═══════════════════════════════════════════════════════════╗');
  console.log('║   React HTML 주입과 정화 설계 비교 데모                  ║');
  console.log('╚═══════════════════════════════════════════════════════════╝');

  const maliciousHtml = '<img src=x onerror="window.__pwned++">';

  console.log('\n입력:', maliciousHtml);

  console.log('\n' + '='.repeat(60));
  console.log('설계 A: 텍스트 자식');
  console.log('='.repeat(60));

  window.__pwned = 0;
  const containerA = document.createElement('div');
  const rootA = createRoot(containerA);

  await act(async () => {
    rootA.render(createElement(DesignATextChild, { userHtml: maliciousHtml }));
  });

  console.log('img 요소 개수:', containerA.querySelectorAll('img').length);
  console.log('textContent:', containerA.textContent);
  console.log('window.__pwned:', window.__pwned);

  await act(async () => {
    rootA.unmount();
  });

  console.log('\n' + '='.repeat(60));
  console.log('설계 B: 원본 HTML 주입 (실패 설계)');
  console.log('='.repeat(60));

  window.__pwned = 0;
  const containerB = document.createElement('div');
  const rootB = createRoot(containerB);

  await act(async () => {
    rootB.render(createElement(DesignBRawInjection, { userHtml: maliciousHtml }));
  });

  console.log('img 요소 개수:', containerB.querySelectorAll('img').length);
  console.log('onerror 속성 개수:', containerB.querySelectorAll('[onerror]').length);
  console.log('innerHTML:', containerB.innerHTML);

  const img = containerB.querySelector('img');
  if (img) {
    img.dispatchEvent(new window.Event('error'));
    console.log('error 이벤트 dispatch 후 window.__pwned:', window.__pwned);
  }

  await act(async () => {
    rootB.unmount();
  });

  console.log('\n' + '='.repeat(60));
  console.log('설계 C: 정화된 HTML');
  console.log('='.repeat(60));

  window.__pwned = 0;
  const containerC = document.createElement('div');
  const rootC = createRoot(containerC);

  await act(async () => {
    rootC.render(createElement(DesignCSanitized, { userHtml: maliciousHtml }));
  });

  console.log('img 요소 개수:', containerC.querySelectorAll('img').length);
  console.log('onerror 속성 개수:', containerC.querySelectorAll('[onerror]').length);
  console.log('innerHTML:', containerC.innerHTML);
  console.log('window.__pwned:', window.__pwned);

  await act(async () => {
    rootC.unmount();
  });

  console.log('\n' + '='.repeat(60));
  console.log('설계 D: 구조화 데이터');
  console.log('='.repeat(60));

  const containerD = document.createElement('div');
  const rootD = createRoot(containerD);

  await act(async () => {
    rootD.render(createElement(DesignDStructured, {
      items: [
        { type: 'text', text: 'plain text ' },
        { type: 'bold', text: 'bold text' },
        { type: 'link', href: 'https://example.com', text: ' link' }
      ]
    }));
  });

  console.log('textContent:', containerD.textContent);
  console.log('innerHTML:', containerD.innerHTML);
  console.log('dangerouslySetInnerHTML 호출 횟수: 0');

  await act(async () => {
    rootD.unmount();
  });

  console.log('\n' + '='.repeat(60));
  console.log('허용된 태그 비교');
  console.log('='.repeat(60));

  const allowedHtml = '<b>bold</b> <i>italic</i> <a href="https://example.com">link</a>';
  
  window.__pwned = 0;
  const containerC2 = document.createElement('div');
  const rootC2 = createRoot(containerC2);

  await act(async () => {
    rootC2.render(createElement(DesignCSanitized, { userHtml: allowedHtml }));
  });

  console.log('입력:', allowedHtml);
  console.log('출력:', containerC2.innerHTML);
  console.log('b 태그:', containerC2.querySelectorAll('b').length);
  console.log('i 태그:', containerC2.querySelectorAll('i').length);
  console.log('a 태그:', containerC2.querySelectorAll('a').length);

  await act(async () => {
    rootC2.unmount();
  });

  console.log('\n데모 완료');
}

demo().catch(err => {
  console.error('데모 실행 중 오류:', err);
  process.exit(1);
});
