process.env.NODE_ENV = 'development';

import {
  chooseForegroundByBrightness,
  chooseForegroundByLuminance,
  createCompositeCachedContrast,
  evaluateBrightnessPair,
  evaluateLuminanceContrast,
  isReadableByBrightnessDelta,
} from './color-contrast.js';

function printSection(title) {
  console.log(`\n=== ${title} ===`);
}

function formatRatio(ratio) {
  return Number(ratio.toFixed(6));
}

printSection('설계 비교 요약');

const greenBg = '#00FF00';
const brightnessGreen = chooseForegroundByBrightness(greenBg);
const luminanceGreen = chooseForegroundByLuminance(greenBg);
const falseReadable = isReadableByBrightnessDelta('#777777', '#FFFFFF');
const wcag777 = evaluateLuminanceContrast('#777777', '#FFFFFF');
const wcagGreenWhite = evaluateLuminanceContrast('#FFFFFF', greenBg);
const wcagGreenBlack = evaluateLuminanceContrast('#000000', greenBg);

console.log(
  JSON.stringify(
    {
      A_BrightnessBadge: {
        background: greenBg,
        chosenForeground: brightnessGreen.foreground,
        average: brightnessGreen.average,
        whiteOnGreenRatio: formatRatio(wcagGreenWhite.ratio),
        blackOnGreenRatio: formatRatio(wcagGreenBlack.ratio),
        worseThanLuminance: brightnessGreen.foreground !== luminanceGreen.foreground,
        falseReadable777onWhite: {
          readableByAverageDelta: falseReadable.readable,
          delta: falseReadable.delta,
          wcagRatio: formatRatio(wcag777.ratio),
          passesAA: wcag777.passesAA,
          displayRounded1: wcag777.displayRounded1,
          roundingCanFalsePass: wcag777.roundingCanFalsePass,
        },
        identicalPairReadableByA: evaluateBrightnessPair('#808080', '#808080').readable,
      },
      B_LuminanceContrast: {
        background: greenBg,
        chosenForeground: luminanceGreen.foreground,
        blackRatio: formatRatio(luminanceGreen.blackRatio),
        whiteRatio: formatRatio(luminanceGreen.whiteRatio),
        blackWhiteRatio: evaluateLuminanceContrast('#000000', '#FFFFFF').ratio,
        identicalRatio: evaluateLuminanceContrast('#336699', '#336699').ratio,
        tieRule: luminanceGreen.tieRule,
      },
      C_CompositeCachedContrast: (() => {
        const engine = createCompositeCachedContrast({ capacity: 8 });
        const opaque = engine.evaluate({ color: '#000000', alpha: 1 }, '#FFFFFF');
        const translucent = engine.evaluate({ color: '#000000', alpha: 0.5 }, '#FFFFFF');
        const hit = engine.evaluate({ color: '#000', alpha: 1 }, '#fff');
        return {
          opaqueRatio: opaque.ratio,
          translucentRatio: formatRatio(translucent.ratio),
          compositedRounded: opaque.compositedRounded,
          cache: engine.getStats(),
          normalizedHit: hit.cacheHit,
        };
      })(),
    },
    null,
    2
  )
);

printSection('데모 표');
console.log('| 설계 | 핵심 관측 |');
console.log('|------|-----------|');
console.log(
  `| A BrightnessBadge | #00FF00→${brightnessGreen.foreground}, #777/#FFF delta=${falseReadable.delta} readable=${falseReadable.readable} / WCAG=${formatRatio(wcag777.ratio)} AA=${wcag777.passesAA} |`
);
console.log(
  `| B LuminanceContrast | #00FF00→${luminanceGreen.foreground}, #000/#FFF=${evaluateLuminanceContrast('#000000', '#FFFFFF').ratio}, roundingFalsePass(#777)=${wcag777.roundingCanFalsePass} |`
);

const demoEngine = createCompositeCachedContrast({ capacity: 8 });
const cOpaque = demoEngine.evaluate({ color: '#000000', alpha: 1 }, '#FFFFFF');
const cHalf = demoEngine.evaluate({ color: '#000000', alpha: 0.5 }, '#FFFFFF');
console.log(
  `| C CompositeCachedContrast | alpha1=${cOpaque.ratio}, alpha0.5=${formatRatio(cHalf.ratio)}, rounded=${cOpaque.compositedRounded}, stats=${JSON.stringify(demoEngine.getStats())} |`
);

printSection('벤치마크 (캐시 유무, 기계 의존)');

function runBenchmark() {
  const colors = ['#000000', '#112233', '#445566', '#778899', '#AABBCC', '#DDEEFF', '#FF0000', '#00FF00'];
  const backgrounds = ['#FFFFFF', '#F5F5F5', '#0A0A0A', '#123456'];
  const alphas = [1, 0.85, 0.5, 0.25];
  const iterations = 2000;

  let uncachedCalculations = 0;
  const uncachedEngine = createCompositeCachedContrast({ capacity: 1 });
  // capacity 1이면 거의 항상 miss에 가깝지만, 공정 비교를 위해 매번 새 엔진 대신
  // clearCache로 캐시를 비활성화한 효과를 낸다.
  const startedUncached = process.hrtime.bigint();
  for (let i = 0; i < iterations; i += 1) {
    const fg = colors[i % colors.length];
    const bg = backgrounds[i % backgrounds.length];
    const alpha = alphas[i % alphas.length];
    uncachedEngine.clearCache();
    uncachedEngine.evaluate({ color: fg, alpha }, bg);
    uncachedCalculations += 1;
  }
  const uncachedNs = Number(process.hrtime.bigint() - startedUncached);

  const cachedEngine = createCompositeCachedContrast({ capacity: 64 });
  let cachedCalculations = 0;
  const startedCached = process.hrtime.bigint();
  for (let i = 0; i < iterations; i += 1) {
    const fg = colors[i % colors.length];
    const bg = backgrounds[i % backgrounds.length];
    const alpha = alphas[i % alphas.length];
    cachedEngine.evaluate({ color: fg, alpha }, bg);
    cachedCalculations += 1;
  }
  const cachedNs = Number(process.hrtime.bigint() - startedCached);
  const cachedStats = cachedEngine.getStats();

  console.log(
    JSON.stringify(
      {
        iterations,
        uncached: {
          operations: uncachedCalculations,
          calculations: uncachedEngine.getStats().misses,
          ms: uncachedNs / 1e6,
        },
        cached: {
          operations: cachedCalculations,
          calculations: cachedStats.misses,
          hits: cachedStats.hits,
          misses: cachedStats.misses,
          ms: cachedNs / 1e6,
        },
        note: 'timings are machine-dependent; tests do not assert timing',
      },
      null,
      2
    )
  );
}

runBenchmark();
