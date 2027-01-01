# React 색 대비·휘도·알파 합성·캐시 설계 비교

배경색에 맞춰 검정/흰색 전경을 고르고, 임의 전경·배경 쌍의 WCAG 2 대비를 검사하는 배지/테마 미리보기 설계를 비교한다. jsdom + react-dom/client createRoot + act로 실제 렌더한다. `process.env.NODE_ENV`는 development, `globalThis.IS_REACT_ACT_ENVIRONMENT`는 true다. 수치는 실행으로 고정했다.

범위: **불투명 배경 + WCAG 2 대비만**. 이 검사기는 전체 접근성 인증을 대체하지 않는다.

## 질문

- RGB 평균 `(R+G+B)/3 >= 128`으로 흑/백을 고르면 언제 더 나쁜 전경을 고르는가?
- 평균 절대차로 “읽기 가능”을 보면 WCAG AA를 통과한 것처럼 보이지만 실제로 실패하는 쌍이 있는가?
- 느슨한 `parseInt` hex 파서는 잘못된 입력에서 무엇을 만드는가?
- sRGB 선형화·상대 휘도·비반올림 대비 비율은 표시용 반올림과 어떻게 어긋나는가?
- 반투명 전경을 불투명 배경에 합성한 뒤 대비를 구하고, 정규화 키 LRU 캐시로 반복 조회를 줄이면 무엇이 보장되는가?

## 확인한 내용

jsdom 환경에서 React 19 (react 19.3.1, react-dom 19.3.1, jsdom 25.0.1)로 실행한 결과다.

### 실패 A: `BrightnessBadge`

- `#00FF00`에서 RGB 평균 85 &lt; 128 → **흰색** 선택. WCAG 비율은 흰색 1.372190 / 검정 15.304 → 더 나쁜 전경.
- `#7DFF00`도 평균 &lt; 128로 흰색을 고르며, 흰 전경 AA 실패·검 전경 AA 통과.
- `#777777` on `#FFFFFF`: 평균 절대차 136 ≥ 128 → A는 readable=true. WCAG 비율 4.478089 &lt; 4.5 → AA 실패.
- 느슨한 파서: `#GGGGGG` → 채널 NaN, `#12`/`#1234` → 일부 NaN. 배지는 `data-has-nan=true`를 표시한다.

### 설계 B: `LuminanceContrast`

- 엄격 파서: `#RGB`/`#RRGGBB`만 (대소문자 무시). `#abc` → `#AABBCC`.
- 선형화 임계 0.04045, 휘도 `0.2126R+0.7152G+0.0722B`, 대비 `(L1+0.05)/(L2+0.05)`.
- 흑/백 중 비율이 큰 쪽 선택. **동률이면 검정** (`prefer-black-when-equal`).
- `#000/#FFF` = 21, 동일색 = 1, 대칭.
- 일반 AA 4.5 / AAA 7, 큰 텍스트 AA 3 / AAA 4.5. **판정은 비반올림 비율**.
- `#777777/#FFFFFF` 비율 4.478089 → AA 실패인데 `toFixed(1)` = 4.5라 표시만 보면 통과처럼 보인다 (`roundingCanFalsePass=true`).
- `#959595/#FFFFFF` 큰 텍스트: 2.995346 &lt; 3 실패, 표시 반올림 3.0 오탐 가능.

### 성공 C: `CompositeCachedContrast`

- 전경 `{ color, alpha }`를 `alpha*fg + (1-alpha)*bg`로 채널 합성. **합성 결과는 정수 반올림 없이 부동소수 유지** (`compositedRounded=false`).
- 이후 B와 동일한 WCAG 대비.
- 캐시 기본 용량 8. 키는 정규화 hex + alpha + textSize. `#abc`와 `#AABBCC`는 동일 항목. 초과 시 가장 오래된 키 FIFO 축출. hit/miss/eviction/rejected 통계.
- 무효 hex·alpha(`NaN`/`Infinity`/범위 밖)는 문서화된 Error를 던지고 캐시를 오염시키지 않는다.

### React: `ContrastChecker`

전경/배경/alpha/텍스트 크기 입력 → check. 성공 시 미리보기, 무효 시 에러 메시지·이전 결과 제거(크래시 없음). reset으로 초기화.

## 설계 비교 표

`npm run demo` 실제 출력 기준.

| 설계 | 핵심 관측 |
|------|-----------|
| A BrightnessBadge | `#00FF00`→`#FFFFFF`, `#777/#FFF` delta=136 readable=true / WCAG=4.478089 AA=false |
| B LuminanceContrast | `#00FF00`→`#000000`, `#000/#FFF`=21, roundingFalsePass(#777)=true |
| C CompositeCachedContrast | alpha1=21, alpha0.5=3.976653, rounded=false, cache capacity=8 |

## 벤치마크 (기계 의존, 테스트는 시간 미검증)

2000회 반복 예시(에이전트 환경): uncached operations=2000 calculations=2000 ≈4.92ms / cached operations=2000 calculations(misses)=8 hits=1992 ≈2.38ms.

## 헷갈리는 점

- “밝아 보이는” 초록/라임은 RGB 평균은 낮아 흰색을 고르기 쉽지만 휘도는 높아 검정이 맞다.
- 표시용 반올림과 AA/AAA 판정을 같은 숫자로 쓰면 경계에서 오탐한다.
- 알파 0은 전경이 사라져 대비 1이 된다. 불투명 배경만 다룬다.

## 한계

- 학습용. WCAG 2 대비만 다루하며 UI 전체·색각·포커스 대비 등은 다루지 않는다.
- 외부 라이브러리는 react, react-dom, jsdom만 사용한다.

## 파일 구성

```
src/
  color-contrast.js        # A/B/C + ContrastChecker
  color-contrast.test.js   # jsdom + act 테스트
  color-contrast-demo.js   # 비교 요약·벤치마크
```

주요 export: `parseHexStrict`, `parseHexLoose`, `chooseForegroundByBrightness`, `chooseForegroundByLuminance`, `evaluateLuminanceContrast`, `createCompositeCachedContrast`, `BrightnessBadgePreview`, `LuminanceContrastPreview`, `CompositeContrastPreview`, `ContrastChecker`.

## 실행 방법

패키지 디렉터리:

```bash
cd packages/react-color-contrast-luminance-composite
npm ci
npm test
npm run demo
```

저장소 루트:

```bash
npm --prefix packages/react-color-contrast-luminance-composite ci
npm --prefix packages/react-color-contrast-luminance-composite test
npm --prefix packages/react-color-contrast-luminance-composite run demo
```

## 테스트 결과

PASS 143 FAIL 0 (테스트 함수 22개, 검증 143개). 예상치 못한 console.error는 0이다. `npm ci` 후 동일.

## 실행 환경

에이전트 환경에서 확인:
- Node.js: v24.24.0
- npm: 10.9.9
- react: 19.3.1
- react-dom: 19.3.1
- jsdom: 25.0.1
