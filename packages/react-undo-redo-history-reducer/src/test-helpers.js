process.env.NODE_ENV = 'development';

import { JSDOM } from 'jsdom';

export function setupTestEnvironment() {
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

let testResults = [];
let failedTests = 0;
const testNames = new Set();

export function resetTestResults() {
  testResults = [];
  failedTests = 0;
  testNames.clear();
}

export function getTestResults() {
  return { results: [...testResults], failedTests };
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

function getReactProps(element) {
  for (const key in element) {
    if (key.startsWith('__reactProps$') || key.startsWith('__reactEventHandlers$')) {
      return element[key];
    }
  }
  return null;
}

export function setInputValue(input, value) {
  const reactProps = getReactProps(input);
  if (reactProps && reactProps.onChange) {
    reactProps.onChange({ target: { value } });
  }
}

export function setTextareaValue(textarea, value) {
  const reactProps = getReactProps(textarea);
  if (reactProps && reactProps.onChange) {
    reactProps.onChange({ target: { value } });
  }
}

export function triggerBlur(element) {
  const reactProps = getReactProps(element);
  if (reactProps && reactProps.onBlur) {
    reactProps.onBlur({});
  }
}
