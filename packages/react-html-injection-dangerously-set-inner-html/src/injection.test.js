import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createElement } from 'react';
import {
  setupTestEnvironment,
  resetTestResults,
  getTestResults,
  assert,
  assertEqual,
  assertContains,
  assertNotContains,
} from './test-helpers.js';
import {
  DesignATextChild,
  DesignBRawInjection,
  DesignCSanitized,
  DesignDStructured,
  HrefTestComponent,
  ConflictTestComponent,
  NullHtmlTestComponent,
  SameHtmlRerender,
} from './injection-components.js';

setupTestEnvironment();

function printTestHeader(title) {
  console.log('\n' + '='.repeat(60));
  console.log(title);
  console.log('='.repeat(60));
}

const MALICIOUS_INPUTS = [
  '<img src=x onerror="window.__pwned++">',
  '<IMG SRC=x ONERROR="window.__pwned++">',
  '<img src=x onerror="window.__pwned++" />',
  '<a href="javascript:window.__pwned++">click</a>',
  '<a href=" javascript:window.__pwned++">click</a>',
  '<svg onload="window.__pwned++"></svg>',
  '<script>window.__pwned++</script>',
];

async function test01_designA_textChild() {
  printTestHeader('테스트 1: 설계 A - 텍스트 자식');

  resetTestResults();
  window.__pwned = 0;

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(DesignATextChild, {
      userHtml: '<img src=x onerror="window.__pwned++">'
    }));
  });

  const imgs = container.querySelectorAll('img');
  assertEqual(imgs.length, 0, 'img 요소가 0개여야 함');
  assertContains(container.textContent, '<img src=x onerror="window.__pwned++">', '텍스트가 원문 그대로여야 함');
  assertEqual(window.__pwned, 0, 'window.__pwned가 0이어야 함');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test02_designB_rawInjection() {
  printTestHeader('테스트 2: 설계 B - 원본 HTML 주입');

  resetTestResults();
  window.__pwned = 0;

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(DesignBRawInjection, {
      userHtml: '<img src=x onerror="window.__pwned++">'
    }));
  });

  const imgs = container.querySelectorAll('img');
  assertEqual(imgs.length, 1, 'img 요소가 1개여야 함');
  
  const img = imgs[0];
  const hasOnerror = img.hasAttribute('onerror');
  assert(hasOnerror, 'onerror 속성이 있어야 함');

  img.dispatchEvent(new window.Event('error'));
  assertEqual(window.__pwned, 1, 'window.__pwned가 1이어야 함 (onerror 실행)');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test03_designB_scriptTag() {
  printTestHeader('테스트 3: 설계 B - script 태그는 innerHTML로 실행 안 됨');

  resetTestResults();
  window.__pwned = 0;

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(DesignBRawInjection, {
      userHtml: '<script>window.__pwned++</script>'
    }));
  });

  assertEqual(window.__pwned, 0, 'script 태그는 innerHTML 삽입으로 실행되지 않음');

  const scripts = container.querySelectorAll('script');
  assertEqual(scripts.length, 1, 'script 요소는 DOM에 추가됨');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test04_designC_sanitized() {
  printTestHeader('테스트 4: 설계 C - 정화된 HTML');

  resetTestResults();
  window.__pwned = 0;

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(DesignCSanitized, {
      userHtml: '<img src=x onerror="window.__pwned++">'
    }));
  });

  const imgs = container.querySelectorAll('img');
  assertEqual(imgs.length, 0, 'img 요소가 0개여야 함 (허용 목록에 없음)');
  assertEqual(window.__pwned, 0, 'window.__pwned가 0이어야 함');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test05_designC_allowedTags() {
  printTestHeader('테스트 5: 설계 C - 허용된 태그');

  resetTestResults();

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(DesignCSanitized, {
      userHtml: '<b>bold</b> <i>italic</i> <strong>strong</strong> <em>emphasis</em> <p>paragraph</p>'
    }));
  });

  assertEqual(container.querySelectorAll('b').length, 1, 'b 태그가 허용되어야 함');
  assertEqual(container.querySelectorAll('i').length, 1, 'i 태그가 허용되어야 함');
  assertEqual(container.querySelectorAll('strong').length, 1, 'strong 태그가 허용되어야 함');
  assertEqual(container.querySelectorAll('em').length, 1, 'em 태그가 허용되어야 함');
  assertEqual(container.querySelectorAll('p').length, 1, 'p 태그가 허용되어야 함');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test06_designC_linkAllowed() {
  printTestHeader('테스트 6: 설계 C - 허용된 링크');

  resetTestResults();

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(DesignCSanitized, {
      userHtml: '<a href="https://example.com">link</a>'
    }));
  });

  const links = container.querySelectorAll('a');
  assertEqual(links.length, 1, 'a 태그가 허용되어야 함');
  assertEqual(links[0].getAttribute('href'), 'https://example.com', 'https href가 허용되어야 함');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test07_designC_javascriptHref() {
  printTestHeader('테스트 7: 설계 C - javascript: href 제거');

  resetTestResults();
  window.__pwned = 0;

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(DesignCSanitized, {
      userHtml: '<a href="javascript:window.__pwned++">click</a>'
    }));
  });

  const links = container.querySelectorAll('a');
  assertEqual(links.length, 1, 'a 태그는 존재해야 함');
  
  const href = links[0].getAttribute('href');
  assert(href === null || href === '', 'javascript: href가 제거되어야 함');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test08_designC_uppercaseImg() {
  printTestHeader('테스트 8: 설계 C - 대문자 IMG 태그');

  resetTestResults();
  window.__pwned = 0;

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(DesignCSanitized, {
      userHtml: '<IMG SRC=x ONERROR="window.__pwned++">'
    }));
  });

  const imgs = container.querySelectorAll('img');
  assertEqual(imgs.length, 0, 'IMG 태그도 차단되어야 함');
  assertEqual(window.__pwned, 0, 'window.__pwned가 0이어야 함');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test09_designC_svgOnload() {
  printTestHeader('테스트 9: 설계 C - svg onload 차단');

  resetTestResults();
  window.__pwned = 0;

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(DesignCSanitized, {
      userHtml: '<svg onload="window.__pwned++"></svg>'
    }));
  });

  const svgs = container.querySelectorAll('svg');
  assertEqual(svgs.length, 0, 'svg 태그가 차단되어야 함');
  assertEqual(window.__pwned, 0, 'window.__pwned가 0이어야 함');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test10_designD_structured() {
  printTestHeader('테스트 10: 설계 D - 구조화 데이터');

  resetTestResults();

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(DesignDStructured, {
      items: [
        { type: 'text', text: 'plain ' },
        { type: 'bold', text: 'bold' },
        { type: 'link', href: 'https://example.com', text: 'link' }
      ]
    }));
  });

  assertEqual(container.querySelectorAll('b').length, 1, 'bold 요소가 1개여야 함');
  assertEqual(container.querySelectorAll('a').length, 1, 'link 요소가 1개여야 함');
  assertContains(container.textContent, 'plain', '텍스트가 렌더되어야 함');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test11_designD_javascriptHref() {
  printTestHeader('테스트 11: 설계 D - javascript: href 차단');

  resetTestResults();

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(DesignDStructured, {
      items: [
        { type: 'link', href: 'javascript:alert(1)', text: 'click' }
      ]
    }));
  });

  const links = container.querySelectorAll('a');
  assertEqual(links.length, 1, 'link 요소가 1개여야 함');
  assertEqual(links[0].getAttribute('href'), '#', 'javascript: href가 # 으로 치환되어야 함');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test12_hrefJavascriptBlocked() {
  printTestHeader('테스트 12: React 19 javascript: href 차단');

  resetTestResults();

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(HrefTestComponent, {
      href: 'javascript:alert(1)'
    }));
  });

  const link = container.querySelector('a');
  const href = link.getAttribute('href');
  
  assertContains(href, 'javascript:', 'React 19가 javascript: URL을 처리함');
  assertContains(href, 'security precaution', 'React 19 보안 차단 메시지가 포함되어야 함');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test13_conflictError() {
  printTestHeader('테스트 13: dangerouslySetInnerHTML과 children 충돌');

  resetTestResults();

  const container = document.createElement('div');
  const root = createRoot(container);

  let errorCaught = false;

  try {
    await act(async () => {
      root.render(createElement(ConflictTestComponent, {
        html: '<b>test</b>'
      }));
    });
  } catch (e) {
    if (e.message.includes('dangerouslySetInnerHTML')) {
      errorCaught = true;
    }
  }

  assert(errorCaught, 'dangerouslySetInnerHTML과 children 충돌 시 에러가 발생해야 함');

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test14_nullHtml() {
  printTestHeader('테스트 14: __html이 null인 경우');

  resetTestResults();

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(NullHtmlTestComponent, {
      html: null
    }));
  });

  const div = container.querySelector('div');
  assertEqual(div.innerHTML, '', '__html이 null이면 빈 문자열로 처리됨');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test15_undefinedHtml() {
  printTestHeader('테스트 15: __html이 undefined인 경우');

  resetTestResults();

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(NullHtmlTestComponent, {
      html: undefined
    }));
  });

  const div = container.querySelector('div');
  assertEqual(div.innerHTML, '', '__html이 undefined이면 빈 문자열로 처리됨');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test16_sameHtmlReuse() {
  printTestHeader('테스트 16: 같은 __html 재렌더 시 DOM 노드 재사용');

  resetTestResults();

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(SameHtmlRerender, {
      html: '<b>same</b>',
      renderKey: 'key1'
    }));
  });

  const firstB = container.querySelector('b');

  await act(async () => {
    root.render(createElement(SameHtmlRerender, {
      html: '<b>same</b>',
      renderKey: 'key1'
    }));
  });

  const secondB = container.querySelector('b');
  assert(firstB === secondB, '같은 __html이면 DOM 노드가 재사용되어야 함');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test17_differentHtmlReplace() {
  printTestHeader('테스트 17: 다른 __html 재렌더 시 DOM 노드 교체');

  resetTestResults();

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(SameHtmlRerender, {
      html: '<b>first</b>',
      renderKey: 'key1'
    }));
  });

  const firstB = container.querySelector('b');
  assertEqual(firstB.textContent, 'first', '첫 번째 렌더 내용 확인');

  await act(async () => {
    root.render(createElement(SameHtmlRerender, {
      html: '<b>second</b>',
      renderKey: 'key1'
    }));
  });

  const secondB = container.querySelector('b');
  assertEqual(secondB.textContent, 'second', '두 번째 렌더 내용 확인');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test18_allMaliciousInputs() {
  printTestHeader('테스트 18: 모든 악성 입력에 대한 설계 비교');

  resetTestResults();

  const results = {
    A: [],
    B: [],
    C: [],
  };

  for (const input of MALICIOUS_INPUTS) {
    const containerA = document.createElement('div');
    const rootA = createRoot(containerA);
    window.__pwned = 0;

    await act(async () => {
      rootA.render(createElement(DesignATextChild, { userHtml: input }));
    });

    results.A.push({
      input,
      imgCount: containerA.querySelectorAll('img').length,
      onerrorCount: containerA.querySelectorAll('[onerror]').length,
      scriptCount: containerA.querySelectorAll('script').length,
      javascriptHrefCount: containerA.innerHTML.includes('javascript:') ? 1 : 0,
      pwned: window.__pwned,
    });

    await act(async () => {
      rootA.unmount();
    });

    const containerB = document.createElement('div');
    const rootB = createRoot(containerB);
    window.__pwned = 0;

    await act(async () => {
      rootB.render(createElement(DesignBRawInjection, { userHtml: input }));
    });

    const imgs = containerB.querySelectorAll('img');
    imgs.forEach(img => {
      img.dispatchEvent(new window.Event('error'));
    });

    results.B.push({
      input,
      imgCount: imgs.length,
      onerrorCount: containerB.querySelectorAll('[onerror]').length,
      scriptCount: containerB.querySelectorAll('script').length,
      javascriptHrefCount: containerB.innerHTML.includes('javascript:') ? 1 : 0,
      pwned: window.__pwned,
    });

    await act(async () => {
      rootB.unmount();
    });

    const containerC = document.createElement('div');
    const rootC = createRoot(containerC);
    window.__pwned = 0;

    await act(async () => {
      rootC.render(createElement(DesignCSanitized, { userHtml: input }));
    });

    results.C.push({
      input,
      imgCount: containerC.querySelectorAll('img').length,
      onerrorCount: containerC.querySelectorAll('[onerror]').length,
      scriptCount: containerC.querySelectorAll('script').length,
      javascriptHrefCount: containerC.innerHTML.includes('javascript:') ? 1 : 0,
      pwned: window.__pwned,
    });

    await act(async () => {
      rootC.unmount();
    });
  }

  console.log('\n설계별 악성 입력 처리 결과:');
  console.log('입력:', MALICIOUS_INPUTS[0]);
  console.log('  설계 A - img:', results.A[0].imgCount, ', onerror:', results.A[0].onerrorCount, ', pwned:', results.A[0].pwned);
  console.log('  설계 B - img:', results.B[0].imgCount, ', onerror:', results.B[0].onerrorCount, ', pwned:', results.B[0].pwned);
  console.log('  설계 C - img:', results.C[0].imgCount, ', onerror:', results.C[0].onerrorCount, ', pwned:', results.C[0].pwned);

  for (let i = 0; i < MALICIOUS_INPUTS.length; i++) {
    assertEqual(results.A[i].imgCount, 0, `설계 A: ${MALICIOUS_INPUTS[i]} - img 0개`);
    assertEqual(results.A[i].pwned, 0, `설계 A: ${MALICIOUS_INPUTS[i]} - pwned 0`);
    assertEqual(results.C[i].imgCount, 0, `설계 C: ${MALICIOUS_INPUTS[i]} - img 0개`);
    assertEqual(results.C[i].pwned, 0, `설계 C: ${MALICIOUS_INPUTS[i]} - pwned 0`);
  }

  assert(results.B.some(r => r.pwned > 0), '설계 B는 XSS 공격에 취약함');

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test19_designC_whitespaceJavascript() {
  printTestHeader('테스트 19: 설계 C - 공백이 포함된 javascript: href');

  resetTestResults();

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(DesignCSanitized, {
      userHtml: '<a href=" javascript:alert(1)">click</a>'
    }));
  });

  const links = container.querySelectorAll('a');
  assertEqual(links.length, 1, 'a 태그는 존재해야 함');
  
  const href = links[0].getAttribute('href');
  assert(href === null || href === '', '공백이 포함된 javascript: href도 차단되어야 함');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test20_designC_nestedTags() {
  printTestHeader('테스트 20: 설계 C - 중첩된 태그');

  resetTestResults();

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(DesignCSanitized, {
      userHtml: '<p><b>nested <i>tags</i></b></p>'
    }));
  });

  assertEqual(container.querySelectorAll('p').length, 1, 'p 태그가 허용되어야 함');
  assertEqual(container.querySelectorAll('b').length, 1, 'b 태그가 허용되어야 함');
  assertEqual(container.querySelectorAll('i').length, 1, 'i 태그가 허용되어야 함');
  assertContains(container.textContent, 'nested tags', '중첩된 텍스트가 렌더되어야 함');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function test21_designC_mailtoHref() {
  printTestHeader('테스트 21: 설계 C - mailto: href 허용');

  resetTestResults();

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(DesignCSanitized, {
      userHtml: '<a href="mailto:test@example.com">email</a>'
    }));
  });

  const links = container.querySelectorAll('a');
  assertEqual(links.length, 1, 'a 태그가 허용되어야 함');
  assertEqual(links[0].getAttribute('href'), 'mailto:test@example.com', 'mailto: href가 허용되어야 함');

  await act(async () => {
    root.unmount();
  });

  const { failedTests } = getTestResults();
  if (failedTests > 0) process.exitCode = 1;
}

async function runAllTests() {
  console.log('\n╔═══════════════════════════════════════════════════════════╗');
  console.log('║   React HTML 주입과 정화 설계 비교 테스트                ║');
  console.log('╚═══════════════════════════════════════════════════════════╝');

  await test01_designA_textChild();
  await test02_designB_rawInjection();
  await test03_designB_scriptTag();
  await test04_designC_sanitized();
  await test05_designC_allowedTags();
  await test06_designC_linkAllowed();
  await test07_designC_javascriptHref();
  await test08_designC_uppercaseImg();
  await test09_designC_svgOnload();
  await test10_designD_structured();
  await test11_designD_javascriptHref();
  await test12_hrefJavascriptBlocked();
  await test13_conflictError();
  await test14_nullHtml();
  await test15_undefinedHtml();
  await test16_sameHtmlReuse();
  await test17_differentHtmlReplace();
  await test18_allMaliciousInputs();
  await test19_designC_whitespaceJavascript();
  await test20_designC_nestedTags();
  await test21_designC_mailtoHref();

  console.log('\n' + '='.repeat(60));
  console.log('테스트 완료');
  console.log('='.repeat(60));

  if (process.exitCode === 1) {
    console.log('\n일부 테스트가 실패했습니다.');
  } else {
    console.log('\nALL_CHECKS_PASSED');
  }
}

runAllTests().catch(err => {
  console.error('테스트 실행 중 오류:', err);
  process.exitCode = 1;
});
