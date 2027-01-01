process.env.NODE_ENV = 'development';

import { createElement, useState } from 'react';

/** 일반 텍스트 AA (WCAG 2). */
export const WCAG_AA_NORMAL = 4.5;
/** 일반 텍스트 AAA (WCAG 2). */
export const WCAG_AAA_NORMAL = 7;
/** 큰 텍스트 AA (WCAG 2). */
export const WCAG_AA_LARGE = 3;
/** 큰 텍스트 AAA (WCAG 2). */
export const WCAG_AAA_LARGE = 4.5;

/** CompositeCachedContrast 기본 캐시 용량. */
export const DEFAULT_CACHE_CAPACITY = 8;

/** BrightnessBadge가 “읽기 가능”으로 판정하는 RGB 평균 절대차 임계값. */
export const BRIGHTNESS_READABLE_DELTA = 128;

const HEX_STRICT_PATTERN = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;

/**
 * 엄격 hex 파서. #RGB / #RRGGBB만 허용(대소문자 무관).
 * 정규화된 #RRGGBB 대문자와 0–255 채널을 반환한다.
 */
export function parseHexStrict(input) {
  if (typeof input !== 'string') {
    throw new TypeError('InvalidHexError: hex must be a string');
  }
  if (!HEX_STRICT_PATTERN.test(input)) {
    throw new Error(`InvalidHexError: expected #RGB or #RRGGBB, got ${JSON.stringify(input)}`);
  }
  const raw = input.slice(1);
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((ch) => `${ch}${ch}`)
          .join('')
      : raw;
  const normalized = `#${full.toUpperCase()}`;
  return {
    normalized,
    r: Number.parseInt(full.slice(0, 2), 16),
    g: Number.parseInt(full.slice(2, 4), 16),
    b: Number.parseInt(full.slice(4, 6), 16),
  };
}

/**
 * 느슨한 파서(실패 설계 A용). # 유무·길이를 거의 검사하지 않고 parseInt만 쓴다.
 * 잘못된 입력에서 NaN 채널이 나올 수 있다.
 */
export function parseHexLoose(input) {
  const text = String(input ?? '');
  const body = text.startsWith('#') ? text.slice(1) : text;
  if (body.length === 3) {
    return {
      r: Number.parseInt(body[0] + body[0], 16),
      g: Number.parseInt(body[1] + body[1], 16),
      b: Number.parseInt(body[2] + body[2], 16),
    };
  }
  return {
    r: Number.parseInt(body.slice(0, 2), 16),
    g: Number.parseInt(body.slice(2, 4), 16),
    b: Number.parseInt(body.slice(4, 6), 16),
  };
}

/** RGB 단순 평균 (R+G+B)/3. */
export function rgbAverage({ r, g, b }) {
  return (r + g + b) / 3;
}

/**
 * WCAG 2 sRGB 채널 선형화. 임계값 0.04045.
 * 채널은 0–255 숫자(합성 결과의 소수 허용).
 */
export function linearizeSrgbChannel(channel) {
  const s = channel / 255;
  if (s <= 0.04045) {
    return s / 12.92;
  }
  return ((s + 0.055) / 1.055) ** 2.4;
}

/** 상대 휘도 Y = 0.2126 R + 0.7152 G + 0.0722 B. */
export function relativeLuminance({ r, g, b }) {
  return (
    0.2126 * linearizeSrgbChannel(r) +
    0.7152 * linearizeSrgbChannel(g) +
    0.0722 * linearizeSrgbChannel(b)
  );
}

/** 대비 비율 (lighter+0.05)/(darker+0.05). 반올림하지 않는다. */
export function contrastRatio(luminanceA, luminanceB) {
  const lighter = Math.max(luminanceA, luminanceB);
  const darker = Math.min(luminanceA, luminanceB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * 반투명 전경을 불투명 배경 위에 채널별 합성한다.
 * 결과 채널은 정수로 반올림하지 않고 부동소수로 유지한다.
 */
export function compositeForegroundOverBackground(foregroundRgb, backgroundRgb, alpha) {
  return {
    r: alpha * foregroundRgb.r + (1 - alpha) * backgroundRgb.r,
    g: alpha * foregroundRgb.g + (1 - alpha) * backgroundRgb.g,
    b: alpha * foregroundRgb.b + (1 - alpha) * backgroundRgb.b,
  };
}

function assertAlpha(alpha) {
  if (typeof alpha !== 'number' || Number.isNaN(alpha) || !Number.isFinite(alpha)) {
    throw new TypeError('InvalidAlphaError: alpha must be a finite number');
  }
  if (alpha < 0 || alpha > 1) {
    throw new RangeError('InvalidAlphaError: alpha must be in [0, 1]');
  }
}

function evaluateThresholds(ratio, textSize) {
  const isLarge = textSize === 'large';
  const aa = isLarge ? WCAG_AA_LARGE : WCAG_AA_NORMAL;
  const aaa = isLarge ? WCAG_AAA_LARGE : WCAG_AAA_NORMAL;
  return {
    textSize: isLarge ? 'large' : 'normal',
    aaThreshold: aa,
    aaaThreshold: aaa,
    passesAA: ratio >= aa,
    passesAAA: ratio >= aaa,
  };
}

/**
 * 실패 설계 A: RGB 평균으로 흑/백을 고르고, 평균 절대차로 가독성을 판정한다.
 */
export function chooseForegroundByBrightness(backgroundHex) {
  const rgb = parseHexLoose(backgroundHex);
  const average = rgbAverage(rgb);
  const foreground = average >= 128 ? '#000000' : '#FFFFFF';
  return {
    background: backgroundHex,
    foreground,
    average,
    method: 'rgb-average',
  };
}

export function isReadableByBrightnessDelta(foregroundHex, backgroundHex) {
  const foreground = parseHexLoose(foregroundHex);
  const background = parseHexLoose(backgroundHex);
  const delta = Math.abs(rgbAverage(foreground) - rgbAverage(background));
  return {
    readable: delta >= BRIGHTNESS_READABLE_DELTA,
    delta,
    threshold: BRIGHTNESS_READABLE_DELTA,
    foregroundAverage: rgbAverage(foreground),
    backgroundAverage: rgbAverage(background),
  };
}

export function evaluateBrightnessPair(foregroundHex, backgroundHex) {
  return {
    design: 'BrightnessBadge',
    ...isReadableByBrightnessDelta(foregroundHex, backgroundHex),
    choice: chooseForegroundByBrightness(backgroundHex),
  };
}

/**
 * 설계 B: WCAG 2 휘도·대비. 흑/백 중 비율이 더 큰 쪽을 고른다.
 * 동률이면 검정(#000000)을 선택한다(결정적 tie rule).
 */
export function chooseForegroundByLuminance(backgroundHex) {
  const background = parseHexStrict(backgroundHex);
  const backgroundLuminance = relativeLuminance(background);
  const blackRatio = contrastRatio(backgroundLuminance, 0);
  const whiteRatio = contrastRatio(backgroundLuminance, 1);
  const foreground = blackRatio >= whiteRatio ? '#000000' : '#FFFFFF';
  return {
    background: background.normalized,
    foreground,
    blackRatio,
    whiteRatio,
    chosenRatio: Math.max(blackRatio, whiteRatio),
    tieRule: 'prefer-black-when-equal',
  };
}

export function evaluateLuminanceContrast(foregroundHex, backgroundHex, options = {}) {
  const textSize = options.textSize === 'large' ? 'large' : 'normal';
  const foreground = parseHexStrict(foregroundHex);
  const background = parseHexStrict(backgroundHex);
  const ratio = contrastRatio(relativeLuminance(foreground), relativeLuminance(background));
  const thresholds = evaluateThresholds(ratio, textSize);
  const displayRounded1 = Number(ratio.toFixed(1));
  return {
    design: 'LuminanceContrast',
    foreground: foreground.normalized,
    background: background.normalized,
    ratio,
    displayRounded1,
    roundingCanFalsePass:
      !thresholds.passesAA && displayRounded1 >= thresholds.aaThreshold,
    ...thresholds,
  };
}

/**
 * 성공 설계 C: 알파 합성 + WCAG 대비 + 정규화 키 LRU 캐시.
 * 캐시 용량 기본 8. 동등 hex(#abc / #AABBCC)는 같은 키를 공유한다.
 * 축출은 삽입 순서 기준 FIFO(가장 오래된 항목 제거).
 */
export function createCompositeCachedContrast(options = {}) {
  const capacity = options.capacity ?? DEFAULT_CACHE_CAPACITY;
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new RangeError('cache capacity must be a positive integer');
  }
  const cache = new Map();
  const stats = { hits: 0, misses: 0, sets: 0, evictions: 0, rejected: 0 };

  function buildCacheKey(foregroundNormalized, backgroundNormalized, alpha, textSize) {
    return `${foregroundNormalized}|${backgroundNormalized}|${alpha}|${textSize}`;
  }

  function evaluate(foregroundSpec, backgroundHex, evalOptions = {}) {
    const textSize = evalOptions.textSize === 'large' ? 'large' : 'normal';
    let foregroundHex;
    let alpha = 1;
    if (foregroundSpec !== null && typeof foregroundSpec === 'object') {
      foregroundHex = foregroundSpec.color;
      alpha = foregroundSpec.alpha;
    } else {
      foregroundHex = foregroundSpec;
    }
    try {
      assertAlpha(alpha);
      const foreground = parseHexStrict(foregroundHex);
      const background = parseHexStrict(backgroundHex);
      const key = buildCacheKey(foreground.normalized, background.normalized, alpha, textSize);
      if (cache.has(key)) {
        stats.hits += 1;
        const cached = cache.get(key);
        cache.delete(key);
        cache.set(key, cached);
        return { ...cached, cacheHit: true };
      }
      stats.misses += 1;
      const composited = compositeForegroundOverBackground(foreground, background, alpha);
      const ratio = contrastRatio(relativeLuminance(composited), relativeLuminance(background));
      const thresholds = evaluateThresholds(ratio, textSize);
      const result = {
        design: 'CompositeCachedContrast',
        foreground: foreground.normalized,
        background: background.normalized,
        alpha,
        composited,
        compositedRounded: false,
        ratio,
        cacheHit: false,
        ...thresholds,
      };
      if (cache.size >= capacity) {
        const oldestKey = cache.keys().next().value;
        cache.delete(oldestKey);
        stats.evictions += 1;
      }
      cache.set(key, { ...result, cacheHit: false });
      stats.sets += 1;
      return result;
    } catch (error) {
      stats.rejected += 1;
      throw error;
    }
  }

  function getStats() {
    return { ...stats, size: cache.size, capacity };
  }

  function clearCache() {
    cache.clear();
  }

  return {
    evaluate,
    getStats,
    clearCache,
    capacity,
  };
}

export function BrightnessBadgePreview({ background, label = 'Badge' }) {
  const choice = chooseForegroundByBrightness(background);
  const rgb = parseHexLoose(background);
  const hasNaN = Number.isNaN(rgb.r) || Number.isNaN(rgb.g) || Number.isNaN(rgb.b);
  return createElement(
    'div',
    {
      'data-testid': 'brightness-badge',
      'data-design': 'BrightnessBadge',
      'data-foreground': choice.foreground,
      'data-average': String(choice.average),
      'data-has-nan': String(hasNaN),
      style: {
        backgroundColor: hasNaN ? 'transparent' : background,
        color: choice.foreground,
        padding: '8px 12px',
      },
    },
    createElement('span', { 'data-testid': 'badge-label' }, label),
    createElement('span', { 'data-testid': 'badge-foreground' }, choice.foreground)
  );
}

export function LuminanceContrastPreview({ background, label = 'Badge' }) {
  const choice = chooseForegroundByLuminance(background);
  return createElement(
    'div',
    {
      'data-testid': 'luminance-preview',
      'data-design': 'LuminanceContrast',
      'data-foreground': choice.foreground,
      'data-chosen-ratio': String(choice.chosenRatio),
      style: {
        backgroundColor: choice.background,
        color: choice.foreground,
        padding: '8px 12px',
      },
    },
    createElement('span', { 'data-testid': 'badge-label' }, label),
    createElement('span', { 'data-testid': 'badge-foreground' }, choice.foreground)
  );
}

export function CompositeContrastPreview({
  foreground,
  background,
  alpha = 1,
  textSize = 'normal',
  engine,
}) {
  const checker = engine ?? createCompositeCachedContrast();
  const result = checker.evaluate({ color: foreground, alpha }, background, { textSize });
  return createElement(
    'div',
    {
      'data-testid': 'composite-preview',
      'data-design': 'CompositeCachedContrast',
      'data-ratio': String(result.ratio),
      'data-passes-aa': String(result.passesAA),
      'data-alpha': String(result.alpha),
      style: {
        backgroundColor: result.background,
        color: result.foreground,
        opacity: result.alpha,
        padding: '8px 12px',
      },
    },
    createElement('span', { 'data-testid': 'composite-ratio' }, String(result.ratio)),
    createElement('span', { 'data-testid': 'composite-aa' }, String(result.passesAA))
  );
}

/**
 * 상태형 대비 검사 패널.
 * 잘못된 입력은 에러 메시지를 보여 주고 결과를 비운다. 크래시하지 않는다.
 */
export function ContrastChecker({ engine } = {}) {
  const [foreground, setForeground] = useState('#000000');
  const [background, setBackground] = useState('#FFFFFF');
  const [alpha, setAlpha] = useState('1');
  const [textSize, setTextSize] = useState('normal');
  const [result, setResult] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const checker = engine ?? createCompositeCachedContrast();

  function executeCheck() {
    try {
      const alphaNumber = Number(alpha);
      const next = checker.evaluate(
        { color: foreground, alpha: alphaNumber },
        background,
        { textSize }
      );
      setResult(next);
      setErrorMessage('');
    } catch (error) {
      setResult(null);
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  }

  function executeReset() {
    setForeground('#000000');
    setBackground('#FFFFFF');
    setAlpha('1');
    setTextSize('normal');
    setResult(null);
    setErrorMessage('');
  }

  return createElement(
    'div',
    {
      'data-testid': 'contrast-checker',
      'data-design': 'ContrastChecker',
      'data-has-result': String(result !== null),
      'data-has-error': String(errorMessage !== ''),
    },
    createElement('label', { key: 'fg-label' }, 'foreground'),
    createElement('input', {
      key: 'fg',
      'data-testid': 'foreground-input',
      value: foreground,
      onChange: (event) => setForeground(event.target.value),
    }),
    createElement('label', { key: 'bg-label' }, 'background'),
    createElement('input', {
      key: 'bg',
      'data-testid': 'background-input',
      value: background,
      onChange: (event) => setBackground(event.target.value),
    }),
    createElement('label', { key: 'alpha-label' }, 'alpha'),
    createElement('input', {
      key: 'alpha',
      'data-testid': 'alpha-input',
      value: alpha,
      onChange: (event) => setAlpha(event.target.value),
    }),
    createElement(
      'select',
      {
        key: 'size',
        'data-testid': 'text-size-select',
        value: textSize,
        onChange: (event) => setTextSize(event.target.value),
      },
      createElement('option', { value: 'normal' }, 'normal'),
      createElement('option', { value: 'large' }, 'large')
    ),
    createElement(
      'button',
      {
        key: 'check',
        type: 'button',
        'data-testid': 'check-button',
        onClick: executeCheck,
      },
      'check'
    ),
    createElement(
      'button',
      {
        key: 'reset',
        type: 'button',
        'data-testid': 'reset-button',
        onClick: executeReset,
      },
      'reset'
    ),
    createElement(
      'div',
      {
        key: 'error',
        'data-testid': 'error-message',
      },
      errorMessage
    ),
    createElement(
      'div',
      {
        key: 'preview',
        'data-testid': 'success-preview',
        style:
          result === null
            ? undefined
            : {
                backgroundColor: result.background,
                color: result.foreground,
                opacity: result.alpha,
              },
      },
      result
        ? `ratio=${result.ratio}; aa=${result.passesAA}; aaa=${result.passesAAA}`
        : ''
    )
  );
}
