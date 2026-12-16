process.env.NODE_ENV = 'development';

import { JSDOM } from 'jsdom';

let testResults = [];
let failedTests = 0;
const testNames = new Set();
let unexpectedConsoleErrors = [];
let originalConsoleError = null;

/**
 * 테스트마다 새 JSDOM으로 격리한다.
 * 뒤로 가기 후 popstate는 비동기로 오므로 act 안에서
 * `await new Promise((r) => setTimeout(r, 20))`처럼 짧게 기다린다.
 */
export function createDom(url = 'http://localhost/list') {
  const dom = new JSDOM(
    '<!DOCTYPE html><html><body><div id="root"></div></body></html>',
    {
      url,
      pretendToBeVisual: true,
    }
  );
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(globalThis, 'navigator', {
    value: dom.window.navigator,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'HTMLElement', {
    value: dom.window.HTMLElement,
    writable: true,
    configurable: true,
  });
  return dom;
}

export function resetTestResults() {
  testResults = [];
  failedTests = 0;
  testNames.clear();
  unexpectedConsoleErrors = [];
}

export function getTestResults() {
  return {
    results: [...testResults],
    failedTests,
    unexpectedConsoleErrors: [...unexpectedConsoleErrors],
  };
}

export function registerTest(name) {
  if (testNames.has(name)) {
    throw new Error(`Duplicate test name: ${name}`);
  }
  testNames.add(name);
}

export function assert(condition, message) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    testResults.push(`FAIL: ${message}`);
    failedTests++;
  } else {
    console.log(`PASS: ${message}`);
    testResults.push(`PASS: ${message}`);
  }
}

export function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    console.error(`FAIL: ${message}`);
    console.error(`   Expected: ${expected}`);
    console.error(`   Actual: ${actual}`);
    testResults.push(`FAIL: ${message} (expected: ${expected}, actual: ${actual})`);
    failedTests++;
  } else {
    console.log(`PASS: ${message}`);
    testResults.push(`PASS: ${message}`);
  }
}

export function assertDeepEqual(actual, expected, message) {
  const actualStr = JSON.stringify(actual);
  const expectedStr = JSON.stringify(expected);
  if (actualStr !== expectedStr) {
    console.error(`FAIL: ${message}`);
    console.error(`   Expected: ${expectedStr}`);
    console.error(`   Actual: ${actualStr}`);
    testResults.push(`FAIL: ${message}`);
    failedTests++;
  } else {
    console.log(`PASS: ${message}`);
    testResults.push(`PASS: ${message}`);
  }
}

export function setInputValue(element, value) {
  const isTextarea = element.tagName === 'TEXTAREA';
  const tracker = element._valueTracker;
  if (tracker) {
    tracker.setValue(element.value);
  }
  const proto = isTextarea ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  descriptor.set.call(element, value);
  element.dispatchEvent(new window.Event('input', { bubbles: true }));
}
export function startConsoleErrorCapture(allowedPredicates = []) {
  unexpectedConsoleErrors = [];
  originalConsoleError = console.error;
  console.error = (...args) => {
    const text = args.map((a) => String(a)).join(' ');
    const allowed = allowedPredicates.some((pred) => pred(text, args));
    if (!allowed && !text.startsWith('FAIL:')) {
      unexpectedConsoleErrors.push(text);
    }
    originalConsoleError.apply(console, args);
  };
}

export function stopConsoleErrorCapture() {
  if (originalConsoleError) {
    console.error = originalConsoleError;
    originalConsoleError = null;
  }
}

createDom();
