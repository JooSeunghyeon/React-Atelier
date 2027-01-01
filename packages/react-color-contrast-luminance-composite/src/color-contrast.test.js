process.env.NODE_ENV = 'development';

import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BRIGHTNESS_READABLE_DELTA,
  DEFAULT_CACHE_CAPACITY,
  WCAG_AA_LARGE,
  WCAG_AA_NORMAL,
  WCAG_AAA_LARGE,
  WCAG_AAA_NORMAL,
  BrightnessBadgePreview,
  ContrastChecker,
  CompositeContrastPreview,
  LuminanceContrastPreview,
  chooseForegroundByBrightness,
  chooseForegroundByLuminance,
  compositeForegroundOverBackground,
  contrastRatio,
  createCompositeCachedContrast,
  evaluateBrightnessPair,
  evaluateLuminanceContrast,
  isReadableByBrightnessDelta,
  linearizeSrgbChannel,
  parseHexLoose,
  parseHexStrict,
  relativeLuminance,
  rgbAverage,
} from './color-contrast.js';

const dom = new JSDOM('<!DOCTYPE html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
});

globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(globalThis, 'navigator', {
  value: dom.window.navigator,
  writable: true,
  configurable: true,
});

let passCount = 0;
let failCount = 0;
let assertionCount = 0;
const unexpectedConsoleErrors = [];
const originalConsoleError = console.error;

console.error = (...args) => {
  const text = args.map(String).join(' ');
  if (text.startsWith('FAIL:')) {
    originalConsoleError(...args);
    return;
  }
  unexpectedConsoleErrors.push(text);
  originalConsoleError(...args);
};

function recordPass(message) {
  assertionCount += 1;
  passCount += 1;
  console.log(`PASS: ${message}`);
}

function recordFail(message, detail) {
  assertionCount += 1;
  failCount += 1;
  console.error(`FAIL: ${message}`);
  if (detail) {
    console.error(`   ${detail}`);
  }
}

function check(condition, message) {
  if (condition) {
    recordPass(message);
  } else {
    recordFail(message);
  }
}

function checkEqual(actual, expected, message) {
  if (Object.is(actual, expected)) {
    recordPass(message);
  } else {
    recordFail(message, `Expected: ${expected} / Actual: ${actual}`);
  }
}

function checkClose(actual, expected, message, epsilon = 1e-12) {
  if (typeof actual === 'number' && Math.abs(actual - expected) <= epsilon) {
    recordPass(message);
  } else {
    recordFail(message, `Expected≈${expected} / Actual: ${actual}`);
  }
}

function checkDeepEqual(actual, expected, message) {
  try {
    assert.deepEqual(actual, expected);
    recordPass(message);
  } catch {
    recordFail(
      message,
      `Expected: ${JSON.stringify(expected)} / Actual: ${JSON.stringify(actual)}`
    );
  }
}

function printTestHeader(title) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(title);
  console.log('='.repeat(60));
}

function text(container, testId) {
  const node = container.querySelector(`[data-testid="${testId}"]`);
  return node ? node.textContent : null;
}

function attr(container, testId, name) {
  const node = container.querySelector(`[data-testid="${testId}"]`);
  return node ? node.getAttribute(name) : null;
}

function getReactProps(element) {
  const key = Object.keys(element).find((name) => name.startsWith('__reactProps$'));
  if (!key) {
    throw new Error('React props not found on element');
  }
  return element[key];
}

async function mount(element) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(element);
  });
  return {
    container,
    root,
    async rerender(next) {
      await act(async () => {
        root.render(next);
      });
    },
    async unmount() {
      await act(async () => {
        root.unmount();
      });
      if (container.parentNode) {
        container.parentNode.removeChild(container);
      }
    },
  };
}

async function setInputValue(input, value) {
  await act(async () => {
    const props = getReactProps(input);
    props.onChange({ target: { value }, currentTarget: { value } });
  });
}

async function click(button) {
  await act(async () => {
    const props = getReactProps(button);
    if (typeof props.onClick === 'function') {
      props.onClick({
        preventDefault() {},
        stopPropagation() {},
      });
      return;
    }
    button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  });
}

async function test01_black_white_and_identical() {
  printTestHeader('테스트 1: 흑/백=21, 동일색=1, 대칭');
  const blackWhite = evaluateLuminanceContrast('#000000', '#FFFFFF');
  const whiteBlack = evaluateLuminanceContrast('#FFFFFF', '#000000');
  const identical = evaluateLuminanceContrast('#336699', '#336699');
  checkEqual(blackWhite.ratio, 21, '검정 대 흰색 대비는 21');
  checkEqual(whiteBlack.ratio, 21, '흰색 대 검정 대비도 21 (대칭)');
  checkEqual(identical.ratio, 1, '동일 색 대비는 1');
  checkEqual(blackWhite.passesAAA, true, '흑/백은 AAA 통과');
  checkEqual(identical.passesAA, false, '동일 색은 AA 실패');
}

async function test02_strict_parser_normalization() {
  printTestHeader('테스트 2: 엄격 파서 정규화·대소문자');
  const short = parseHexStrict('#aBc');
  const long = parseHexStrict('#AABBCC');
  checkEqual(short.normalized, '#AABBCC', '#abc → #AABBCC');
  checkEqual(long.normalized, '#AABBCC', '#AABBCC 유지');
  checkDeepEqual(
    { r: short.r, g: short.g, b: short.b },
    { r: 170, g: 187, b: 204 },
    '단축형 채널 확장'
  );
  checkEqual(parseHexStrict('#FfFfFf').normalized, '#FFFFFF', '대소문자 무시');
}

async function test03_strict_parser_invalid_inputs() {
  printTestHeader('테스트 3: 엄격 파서 무효 입력');
  const invalids = ['#', '#12', '#1234', '#GGGGGG', 'FFFFFF', 12345, null, undefined, ''];
  for (const value of invalids) {
    let threw = false;
    try {
      parseHexStrict(value);
    } catch (error) {
      threw = true;
      check(
        error instanceof Error,
        `무효 입력 ${JSON.stringify(value)}는 Error를 던진다`
      );
    }
    check(threw, `무효 입력 ${JSON.stringify(value)}는 throw`);
  }
}

async function test04_brightness_picks_worse_foreground() {
  printTestHeader('테스트 4: BrightnessBadge 최악 전경 선택 (#00FF00)');
  const choice = chooseForegroundByBrightness('#00FF00');
  const luminanceChoice = chooseForegroundByLuminance('#00FF00');
  const whiteRatio = contrastRatio(relativeLuminance(parseHexStrict('#FFFFFF')), relativeLuminance(parseHexStrict('#00FF00')));
  const blackRatio = contrastRatio(relativeLuminance(parseHexStrict('#000000')), relativeLuminance(parseHexStrict('#00FF00')));
  checkEqual(choice.foreground, '#FFFFFF', 'A는 #00FF00에서 흰색을 고른다');
  checkEqual(luminanceChoice.foreground, '#000000', 'B는 #00FF00에서 검정을 고른다');
  check(whiteRatio < blackRatio, '흰색 대비가 검정보다 낮다');
  checkClose(choice.average, 85, 'RGB 평균 85');
  check(choice.average < 128, '평균 < 128이라 흰색 선택');
}

async function test05_brightness_false_readable_wcag_fail() {
  printTestHeader('테스트 5: 평균차로 가독 판정하지만 WCAG 실패 (#777/#FFF)');
  const brightness = isReadableByBrightnessDelta('#777777', '#FFFFFF');
  const wcag = evaluateLuminanceContrast('#777777', '#FFFFFF');
  checkEqual(brightness.delta, 136, '평균 절대차 136');
  checkEqual(brightness.readable, true, 'A는 읽기 가능으로 판정');
  checkEqual(brightness.threshold, BRIGHTNESS_READABLE_DELTA, '임계값 128');
  check(wcag.ratio < WCAG_AA_NORMAL, 'WCAG 비율은 4.5 미만');
  checkEqual(wcag.passesAA, false, 'B는 일반 텍스트 AA 실패');
  checkClose(wcag.ratio, 4.478089453577214, '실제 비율 ≈ 4.478');
}

async function test06_brightness_loose_parse_nan() {
  printTestHeader('테스트 6: 느슨한 parseInt가 NaN/오색을 만든다');
  const bad = parseHexLoose('#GGGGGG');
  check(Number.isNaN(bad.r), '#GGGGGG r=NaN');
  check(Number.isNaN(bad.g), '#GGGGGG g=NaN');
  check(Number.isNaN(bad.b), '#GGGGGG b=NaN');
  const short = parseHexLoose('#12');
  checkEqual(short.r, 0x12, '#12 r=0x12');
  check(Number.isNaN(short.g), '#12 g=NaN');
  check(Number.isNaN(short.b), '#12 b=NaN');
  const four = parseHexLoose('#1234');
  checkEqual(four.r, 0x12, '#1234 r');
  checkEqual(four.g, 0x34, '#1234 g');
  check(Number.isNaN(four.b), '#1234 b=NaN');
  const pair = evaluateBrightnessPair('#GG0000', '#FFFFFF');
  check(Number.isNaN(pair.delta), 'NaN 전경의 delta는 NaN');
  checkEqual(pair.readable, false, 'NaN delta >= 128은 false');
}

async function test07_luminance_formula_and_thresholds() {
  printTestHeader('테스트 7: 선형화·휘도·임계값(비반올림)');
  checkClose(linearizeSrgbChannel(0), 0, '0 선형화');
  checkClose(linearizeSrgbChannel(255), 1, '255 선형화');
  const edge = 0.04045 * 255;
  const below = linearizeSrgbChannel(edge - 0.01);
  const above = linearizeSrgbChannel(edge + 0.01);
  check(below < above, '0.04045 경계 전후 선형화 연속적 상승');
  const white = relativeLuminance(parseHexStrict('#FFFFFF'));
  const black = relativeLuminance(parseHexStrict('#000000'));
  checkEqual(white, 1, '흰색 휘도 1');
  checkEqual(black, 0, '검정 휘도 0');
  const underAa = evaluateLuminanceContrast('#777777', '#FFFFFF', { textSize: 'normal' });
  checkEqual(underAa.passesAA, false, '4.478은 일반 AA 실패');
  checkEqual(underAa.passesAAA, false, '4.478은 AAA 실패');
  const passAa = evaluateLuminanceContrast('#767676', '#FFFFFF', { textSize: 'normal' });
  checkEqual(passAa.passesAA, true, '#767676은 일반 AA 통과');
  checkEqual(passAa.passesAAA, false, '#767676은 AAA 실패');
  const aaa = evaluateLuminanceContrast('#595959', '#FFFFFF', { textSize: 'normal' });
  checkEqual(aaa.passesAAA, true, '#595959는 AAA 통과');
  check(aaa.ratio >= WCAG_AAA_NORMAL, 'AAA 임계 7 이상');
}

async function test08_rounding_false_pass_and_large_text() {
  printTestHeader('테스트 8: 표시 반올림 오탐·큰 텍스트 임계');
  const rounded = evaluateLuminanceContrast('#777777', '#FFFFFF');
  checkEqual(rounded.displayRounded1, 4.5, 'toFixed(1)은 4.5');
  checkEqual(rounded.roundingCanFalsePass, true, '반올림하면 AA 통과처럼 보인다');
  checkEqual(rounded.passesAA, false, '비반올림 판정은 실패');
  const largeFail = evaluateLuminanceContrast('#959595', '#FFFFFF', { textSize: 'large' });
  check(largeFail.ratio < WCAG_AA_LARGE, '큰 텍스트 AA 임계 미만');
  checkEqual(largeFail.passesAA, false, '큰 텍스트 AA 실패');
  checkEqual(Number(largeFail.ratio.toFixed(1)), 3, '표시 반올림 3.0 오탐 가능');
  const largePass = evaluateLuminanceContrast('#949494', '#FFFFFF', { textSize: 'large' });
  checkEqual(largePass.passesAA, true, '#949494 큰 텍스트 AA 통과');
  checkEqual(largePass.aaThreshold, WCAG_AA_LARGE, '큰 텍스트 AA=3');
  checkEqual(largePass.aaaThreshold, WCAG_AAA_LARGE, '큰 텍스트 AAA=4.5');
}

async function test09_luminance_tie_rule_deterministic() {
  printTestHeader('테스트 9: 흑/백 선택 tie rule');
  const mid = chooseForegroundByLuminance('#757575');
  checkEqual(mid.tieRule, 'prefer-black-when-equal', 'tie rule 문서화');
  check(
    mid.blackRatio >= mid.whiteRatio
      ? mid.foreground === '#000000'
      : mid.foreground === '#FFFFFF',
    '더 높은 비율(동률 시 검정)을 선택'
  );
  const green = chooseForegroundByLuminance('#00FF00');
  checkEqual(green.foreground, '#000000', '고휘도 녹에서는 검정');
  const navy = chooseForegroundByLuminance('#000080');
  checkEqual(navy.foreground, '#FFFFFF', '저휘도 남색에서는 흰색');
}

async function test10_composite_alpha_bounds() {
  printTestHeader('테스트 10: 알파 0/1·합성·비반올림');
  const engine = createCompositeCachedContrast();
  const opaque = engine.evaluate({ color: '#000000', alpha: 1 }, '#FFFFFF');
  const invisible = engine.evaluate({ color: '#000000', alpha: 0 }, '#FFFFFF');
  checkEqual(opaque.ratio, 21, 'alpha=1 검정/흰 = 21');
  checkEqual(invisible.ratio, 1, 'alpha=0이면 배경만 남아 대비 1');
  checkEqual(opaque.compositedRounded, false, '합성 채널 반올림 없음 문서값');
  const half = compositeForegroundOverBackground(
    { r: 0, g: 0, b: 0 },
    { r: 255, g: 255, b: 255 },
    0.5
  );
  checkDeepEqual(half, { r: 127.5, g: 127.5, b: 127.5 }, '0.5 합성은 127.5 유지');
  checkEqual(opaque.passesAA, true, 'alpha=1 AA 통과');
  checkEqual(invisible.passesAA, false, 'alpha=0 AA 실패');
}

async function test11_composite_invalid_alpha_and_hex() {
  printTestHeader('테스트 11: 무효 alpha/hex는 throw·캐시 비오염');
  const engine = createCompositeCachedContrast({ capacity: 4 });
  const before = engine.getStats();
  const invalidAlphas = [-0.1, 1.1, Number.NaN, Number.POSITIVE_INFINITY];
  for (const alpha of invalidAlphas) {
    let threw = false;
    try {
      engine.evaluate({ color: '#000000', alpha }, '#FFFFFF');
    } catch {
      threw = true;
    }
    check(threw, `alpha=${String(alpha)} throw`);
  }
  let hexThrew = false;
  try {
    engine.evaluate({ color: '#12', alpha: 1 }, '#FFFFFF');
  } catch {
    hexThrew = true;
  }
  check(hexThrew, '짧은 hex throw');
  const after = engine.getStats();
  checkEqual(after.size, 0, '실패 후 캐시 크기 0');
  checkEqual(after.hits, before.hits, '실패는 hit를 늘리지 않음');
  check(after.rejected >= invalidAlphas.length + 1, 'rejected 통계 증가');
  const ok = engine.evaluate({ color: '#000000', alpha: 1 }, '#FFFFFF');
  checkEqual(ok.ratio, 21, '실패 후에도 정상 평가 가능');
  checkEqual(engine.getStats().size, 1, '성공만 캐시에 들어감');
}

async function test12_cache_hit_miss_normalization_eviction() {
  printTestHeader('테스트 12: 캐시 hit/miss·정규화·축출');
  const engine = createCompositeCachedContrast({ capacity: 2 });
  const first = engine.evaluate({ color: '#abc', alpha: 1 }, '#ffffff');
  const second = engine.evaluate({ color: '#AABBCC', alpha: 1 }, '#FFFFFF');
  checkEqual(first.cacheHit, false, '첫 조회 miss');
  checkEqual(second.cacheHit, true, '#abc와 #AABBCC 동일 키 hit');
  checkEqual(first.foreground, '#AABBCC', '정규화된 전경');
  checkEqual(first.background, '#FFFFFF', '정규화된 배경');
  engine.evaluate({ color: '#112233', alpha: 1 }, '#000000');
  engine.evaluate({ color: '#445566', alpha: 1 }, '#000000');
  const stats = engine.getStats();
  checkEqual(stats.capacity, 2, '용량 2');
  checkEqual(stats.size, 2, '축출 후 크기 2');
  check(stats.evictions >= 1, '용량 초과 시 축출');
  const again = engine.evaluate({ color: '#abc', alpha: 1 }, '#ffffff');
  checkEqual(again.cacheHit, false, '축출된 키는 다시 miss');
  checkEqual(DEFAULT_CACHE_CAPACITY, 8, '기본 용량 상수 8');
}

async function test13_inputs_not_mutated() {
  printTestHeader('테스트 13: 입력 객체 비변이');
  const fg = { color: '#00ff00', alpha: 0.8 };
  const fgClone = { ...fg };
  const bg = '#112233';
  const engine = createCompositeCachedContrast();
  engine.evaluate(fg, bg, { textSize: 'large' });
  checkDeepEqual(fg, fgClone, 'foregroundSpec 비변이');
  const rgb = { r: 10, g: 20, b: 30 };
  const rgbClone = { ...rgb };
  rgbAverage(rgb);
  relativeLuminance(rgb);
  linearizeSrgbChannel(rgb.r);
  checkDeepEqual(rgb, rgbClone, 'rgb 객체 비변이');
}

async function test14_react_brightness_and_luminance_previews() {
  printTestHeader('테스트 14: React 미리보기 A/B');
  const a = await mount(createElement(BrightnessBadgePreview, { background: '#00FF00' }));
  checkEqual(attr(a.container, 'brightness-badge', 'data-foreground'), '#FFFFFF', 'A 미리보기 흰색');
  checkEqual(text(a.container, 'badge-foreground'), '#FFFFFF', 'A 라벨 전경');
  await a.unmount();
  const nanMount = await mount(createElement(BrightnessBadgePreview, { background: '#GG0000' }));
  checkEqual(attr(nanMount.container, 'brightness-badge', 'data-has-nan'), 'true', '느슨 파서 NaN 표시');
  await nanMount.unmount();
  const b = await mount(createElement(LuminanceContrastPreview, { background: '#00FF00' }));
  checkEqual(attr(b.container, 'luminance-preview', 'data-foreground'), '#000000', 'B 미리보기 검정');
  await b.unmount();
}

async function test15_react_composite_preview() {
  printTestHeader('테스트 15: React 합성 미리보기');
  const engine = createCompositeCachedContrast();
  const mounted = await mount(
    createElement(CompositeContrastPreview, {
      foreground: '#000000',
      background: '#FFFFFF',
      alpha: 1,
      engine,
    })
  );
  checkEqual(attr(mounted.container, 'composite-preview', 'data-passes-aa'), 'true', '합성 미리보기 AA');
  checkEqual(text(mounted.container, 'composite-aa'), 'true', 'AA 텍스트');
  await mounted.unmount();
}

async function test16_contrast_checker_success_and_reset() {
  printTestHeader('테스트 16: ContrastChecker 성공·리셋');
  const engine = createCompositeCachedContrast();
  const mounted = await mount(createElement(ContrastChecker, { engine }));
  const { container } = mounted;
  await setInputValue(container.querySelector('[data-testid="foreground-input"]'), '#000000');
  await setInputValue(container.querySelector('[data-testid="background-input"]'), '#FFFFFF');
  await setInputValue(container.querySelector('[data-testid="alpha-input"]'), '1');
  await click(container.querySelector('[data-testid="check-button"]'));
  checkEqual(attr(container, 'contrast-checker', 'data-has-result'), 'true', '성공 결과 표시');
  checkEqual(attr(container, 'contrast-checker', 'data-has-error'), 'false', '에러 없음');
  check(text(container, 'success-preview').includes('ratio=21'), '미리보기에 ratio=21');
  await click(container.querySelector('[data-testid="reset-button"]'));
  checkEqual(attr(container, 'contrast-checker', 'data-has-result'), 'false', '리셋 후 결과 제거');
  checkEqual(container.querySelector('[data-testid="foreground-input"]').value, '#000000', '리셋 전경 값');
  checkEqual(container.querySelector('[data-testid="background-input"]').value, '#FFFFFF', '리셋 배경 값');
  checkEqual(container.querySelector('[data-testid="alpha-input"]').value, '1', '리셋 alpha');
  checkEqual(text(container, 'error-message'), '', '리셋 후 에러 비움');
  await mounted.unmount();
}

async function test17_contrast_checker_invalid_clears_result() {
  printTestHeader('테스트 17: ContrastChecker 무효 입력·결과 제거');
  const engine = createCompositeCachedContrast();
  const mounted = await mount(createElement(ContrastChecker, { engine }));
  const { container } = mounted;
  await click(container.querySelector('[data-testid="check-button"]'));
  checkEqual(attr(container, 'contrast-checker', 'data-has-result'), 'true', '먼저 성공');
  await setInputValue(container.querySelector('[data-testid="foreground-input"]'), '#GGGGGG');
  await click(container.querySelector('[data-testid="check-button"]'));
  checkEqual(attr(container, 'contrast-checker', 'data-has-result'), 'false', '무효 시 결과 제거');
  checkEqual(attr(container, 'contrast-checker', 'data-has-error'), 'true', '에러 표시');
  check(
    text(container, 'error-message').includes('InvalidHexError'),
    'InvalidHexError 메시지'
  );
  checkEqual(text(container, 'success-preview'), '', '성공 미리보기 비움');
  await setInputValue(container.querySelector('[data-testid="foreground-input"]'), '#000000');
  await setInputValue(container.querySelector('[data-testid="alpha-input"]'), '2');
  await click(container.querySelector('[data-testid="check-button"]'));
  check(
    text(container, 'error-message').includes('InvalidAlphaError'),
    '범위 밖 alpha 에러'
  );
  await mounted.unmount();
}

async function test18_contrast_checker_large_text_and_alpha() {
  printTestHeader('테스트 18: ContrastChecker large·반투명');
  const engine = createCompositeCachedContrast();
  const mounted = await mount(createElement(ContrastChecker, { engine }));
  const { container } = mounted;
  await setInputValue(container.querySelector('[data-testid="foreground-input"]'), '#959595');
  await setInputValue(container.querySelector('[data-testid="background-input"]'), '#FFFFFF');
  await setInputValue(container.querySelector('[data-testid="alpha-input"]'), '1');
  await act(async () => {
    const select = container.querySelector('[data-testid="text-size-select"]');
    const props = getReactProps(select);
    props.onChange({ target: { value: 'large' }, currentTarget: { value: 'large' } });
  });
  await click(container.querySelector('[data-testid="check-button"]'));
  check(
    text(container, 'success-preview').includes('aa=false'),
    'large에서도 #959595 AA 실패'
  );
  await setInputValue(container.querySelector('[data-testid="foreground-input"]'), '#000000');
  await setInputValue(container.querySelector('[data-testid="alpha-input"]'), '0');
  await click(container.querySelector('[data-testid="check-button"]'));
  check(text(container, 'success-preview').includes('ratio=1'), 'alpha=0 대비 1');
  await mounted.unmount();
}

async function test19_symmetry_and_shorthand_evaluate() {
  printTestHeader('테스트 19: 단축형 평가·대칭·평균 헬퍼');
  const a = evaluateLuminanceContrast('#000', '#fff');
  const b = evaluateLuminanceContrast('#FFFFFF', '#000000');
  checkEqual(a.ratio, 21, '단축형도 21');
  checkEqual(b.ratio, 21, '대칭 21');
  checkEqual(a.foreground, '#000000', '단축 전경 정규화');
  checkEqual(a.background, '#FFFFFF', '단축 배경 정규화');
  checkEqual(rgbAverage({ r: 0, g: 0, b: 255 }), 85, '파랑 평균 85');
}

async function test20_threshold_equality_and_near() {
  printTestHeader('테스트 20: 임계 동등·근접값');
  const exactBlackWhite = evaluateLuminanceContrast('#000000', '#FFFFFF');
  checkEqual(exactBlackWhite.ratio >= WCAG_AAA_NORMAL, true, '21 >= 7');
  const justBelowAa = evaluateLuminanceContrast('#777777', '#FFFFFF');
  checkEqual(justBelowAa.ratio >= WCAG_AA_NORMAL, false, '4.478 < 4.5 동등 아님');
  const justAboveAa = evaluateLuminanceContrast('#767676', '#FFFFFF');
  checkEqual(justAboveAa.ratio >= WCAG_AA_NORMAL, true, '#767676 >= 4.5');
  const justBelowLarge = evaluateLuminanceContrast('#959595', '#FFFFFF', { textSize: 'large' });
  checkEqual(justBelowLarge.ratio >= WCAG_AA_LARGE, false, '2.995 < 3');
  const justAboveLarge = evaluateLuminanceContrast('#949494', '#FFFFFF', { textSize: 'large' });
  checkEqual(justAboveLarge.ratio >= WCAG_AA_LARGE, true, '3.033 >= 3');
  const justBelowAaa = evaluateLuminanceContrast('#5A5A5A', '#FFFFFF');
  checkEqual(justBelowAaa.passesAAA, false, '#5A5A5A AAA 실패');
  const justAboveAaa = evaluateLuminanceContrast('#595959', '#FFFFFF');
  checkEqual(justAboveAaa.passesAAA, true, '#595959 AAA 통과');
}

async function test21_brightness_pair_report_and_green_worse() {
  printTestHeader('테스트 21: Brightness 페어 리포트·#7DFF00');
  const pair = evaluateBrightnessPair('#FFFFFF', '#7DFF00');
  checkEqual(pair.choice.foreground, '#FFFFFF', '#7DFF00도 흰색 선택');
  check(pair.readable, '흰 전경은 평균차로 가독으로 봄');
  const wcagWhite = evaluateLuminanceContrast('#FFFFFF', '#7DFF00');
  const wcagBlack = evaluateLuminanceContrast('#000000', '#7DFF00');
  check(wcagWhite.ratio < wcagBlack.ratio, '실제 WCAG는 검정이 더 나음');
  checkEqual(wcagWhite.passesAA, false, '흰+#7DFF00 AA 실패');
  checkEqual(wcagBlack.passesAA, true, '검+#7DFF00 AA 통과');
}

async function test22_cache_stats_and_string_foreground() {
  printTestHeader('테스트 22: 문자열 전경·통계·capacity 검증');
  let threw = false;
  try {
    createCompositeCachedContrast({ capacity: 0 });
  } catch {
    threw = true;
  }
  check(threw, 'capacity 0 거부');
  const engine = createCompositeCachedContrast({ capacity: 3 });
  engine.evaluate('#000000', '#FFFFFF');
  engine.evaluate('#000000', '#FFFFFF');
  const stats = engine.getStats();
  checkEqual(stats.hits, 1, '문자열 전경 경로 hit');
  checkEqual(stats.misses, 1, '문자열 전경 경로 miss');
  checkEqual(stats.sets, 1, 'sets=1');
}

async function runAll() {
  const tests = [
    test01_black_white_and_identical,
    test02_strict_parser_normalization,
    test03_strict_parser_invalid_inputs,
    test04_brightness_picks_worse_foreground,
    test05_brightness_false_readable_wcag_fail,
    test06_brightness_loose_parse_nan,
    test07_luminance_formula_and_thresholds,
    test08_rounding_false_pass_and_large_text,
    test09_luminance_tie_rule_deterministic,
    test10_composite_alpha_bounds,
    test11_composite_invalid_alpha_and_hex,
    test12_cache_hit_miss_normalization_eviction,
    test13_inputs_not_mutated,
    test14_react_brightness_and_luminance_previews,
    test15_react_composite_preview,
    test16_contrast_checker_success_and_reset,
    test17_contrast_checker_invalid_clears_result,
    test18_contrast_checker_large_text_and_alpha,
    test19_symmetry_and_shorthand_evaluate,
    test20_threshold_equality_and_near,
    test21_brightness_pair_report_and_green_worse,
    test22_cache_stats_and_string_foreground,
  ];
  for (const test of tests) {
    await test();
  }
  const unexpected = unexpectedConsoleErrors.filter((entry) => !entry.includes('ReactDOMTestUtils'));
  console.log(`\n${'='.repeat(60)}`);
  console.log(`결과: PASS ${passCount} FAIL ${failCount}`);
  console.log(`검증(assertion): ${assertionCount}개`);
  console.log(`테스트 함수: ${tests.length}개`);
  console.log(`예상치 못한 console.error: ${unexpected.length}`);
  console.log('='.repeat(60));
  if (failCount > 0 || unexpected.length > 0) {
    process.exitCode = 1;
  }
}

runAll().catch((error) => {
  console.error(error);
  process.exit(1);
});
