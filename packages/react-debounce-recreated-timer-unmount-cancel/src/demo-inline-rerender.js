process.env.NODE_ENV = 'development';

import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { JSDOM } from 'jsdom';
import { createFakeClock } from './debounce.js';
import { useDesignEEffectTimer } from './debounce-components.js';

global.IS_REACT_ACT_ENVIRONMENT = true;

function setupEnv() {
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost',
    pretendToBeVisual: true,
  });
  global.window = dom.window;
  global.document = dom.window.document;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(global, 'navigator', {
    value: dom.window.navigator,
    writable: true,
    configurable: true,
  });
  return dom;
}

setupEnv();
const clock = createFakeClock();
const calls = [];
const root = createRoot(document.getElementById('root'));

let containerRef;
let renderCount = 0;
function Wrapper() {
  renderCount++;
  const onSearch = (q, cat) => calls.push({ q, cat, render: renderCount });
  const container = useDesignEEffectTimer(onSearch, 'books', clock);
  containerRef = container;
  return null;
}

act(() => {
  root.render(createElement(Wrapper));
});

act(() => {
  containerRef.handleChange('test');
});
clock.advance(100);

act(() => {
  root.render(createElement(Wrapper));
});

clock.advance(200);
const callsAt200 = calls.length;
clock.advance(100);
const callsAt300 = calls.length;

console.log('부모 인라인 onSearch 재렌더 (설계 E):');
console.log(`  200ms 시점: ${callsAt200}회`);
console.log(`  300ms 시점: ${callsAt300}회`);
if (calls.length > 0) {
  console.log(`  렌더 카운트: ${calls[0].render} (타이머 재시작됨)`);
}
