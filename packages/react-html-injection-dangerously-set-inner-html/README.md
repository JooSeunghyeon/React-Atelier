# React dangerouslySetInnerHTML 주입과 정화 설계 비교

React에서 사용자 입력 HTML 문자열을 DOM에 렌더링하는 4가지 설계 방식의 동작과 보안 차이를 비교하는 예제다. 모든 테스트는 jsdom 환경에서 실제로 실행되며, XSS 공격 벡터를 결정적으로 검증한다.

## 질문

사용자가 입력한 HTML 문자열을 React 컴포넌트에서 렌더링할 때, 각 설계는 `<img src=x onerror="window.__pwned++">` 같은 악성 입력을 어떻게 처리하는가?

## 확인한 내용

jsdom 환경에서 React 19 (react 19.3.1, react-dom 19.3.1, jsdom 25.0.1, Node.js v22.23.4)로 실행한 결과다.

### 설계 A: 텍스트 자식

사용자 입력을 텍스트 자식으로 렌더한다.

```javascript
function DesignATextChild({ userHtml }) {
  return <div>{userHtml}</div>;
}
```

**동작:**
- 문자열은 텍스트 노드로 삽입되어 HTML이 파싱되지 않는다.
- `<img src=x onerror="...">` 입력 시 img 요소가 0개이고 textContent가 원문 그대로다.
- window.__pwned는 증가하지 않는다.

### 설계 B: 원본 HTML 주입 (실패 설계)

사용자 입력을 dangerouslySetInnerHTML로 그대로 주입한다.

```javascript
function DesignBRawInjection({ userHtml }) {
  return <div dangerouslySetInnerHTML={{ __html: userHtml }} />;
}
```

**동작:**
- HTML이 파싱되어 실제 DOM 요소로 추가된다.
- `<img src=x onerror="window.__pwned++">` 입력 시 img 요소가 1개, onerror 속성이 존재한다.
- img 요소에 error 이벤트를 dispatch하면 onerror 핸들러가 실행되어 window.__pwned가 1 증가한다.
- `<script>window.__pwned++</script>` 태그는 innerHTML 삽입으로 실행되지 않는다 (script 요소는 DOM에 추가되지만 코드는 실행 안 됨).

### 설계 C: 허용 목록 정화

외부 라이브러리 없이 직접 만든 sanitizeHtml 함수로 정화한 결과를 주입한다.

```javascript
function DesignCSanitized({ userHtml }) {
  const sanitized = sanitizeHtml(userHtml);
  return <div dangerouslySetInnerHTML={{ __html: sanitized }} />;
}
```

**정화 규칙:**
- 허용 태그: b, i, em, strong, p, br, ul, ol, li, a
- a 태그의 href는 http:, https:, mailto: 프로토콜만 허용
- 모든 on* 속성 (onerror, onclick 등) 제거
- 허용 목록 밖 태그는 자식 텍스트만 남기고 제거
- DOMParser와 template 요소 사용

**동작:**
- `<img src=x onerror="...">` 입력 시 img 태그가 허용 목록에 없으므로 img 요소가 0개다.
- `<IMG SRC=x ONERROR="...">` (대문자) 입력도 차단된다.
- `<a href="javascript:alert(1)">` 입력 시 href 속성이 제거된다.
- `<a href=" javascript:alert(1)">` (공백 포함) 입력도 차단된다.
- `<svg onload="...">` 입력 시 svg 태그가 차단된다.
- `<script>` 태그 입력 시 허용 목록에 없으므로 제거되고 빈 문자열이 남는다.
- window.__pwned는 증가하지 않는다.

### 설계 D: 구조화 데이터

HTML 문자열 대신 구조화된 데이터 배열을 받아 React 요소로 렌더한다.

```javascript
function DesignDStructured({ items }) {
  return (
    <div>
      {items.map((item, index) => {
        if (item.type === 'text') return <span key={index}>{item.text}</span>;
        if (item.type === 'bold') return <b key={index}>{item.text}</b>;
        if (item.type === 'link') {
          const url = new URL(item.href, 'http://dummy');
          const href = ['http:', 'https:', 'mailto:'].includes(url.protocol)
            ? item.href
            : '#';
          return <a key={index} href={href}>{item.text}</a>;
        }
        return null;
      })}
    </div>
  );
}
```

**동작:**
- dangerouslySetInnerHTML을 호출하지 않는다.
- `{ type: 'link', href: 'javascript:alert(1)', text: 'click' }` 입력 시 href가 '#'으로 치환된다.
- URL 파서로 프로토콜을 검증한다.

## 설계 비교 표

악성 입력 7개에 대한 실제 실행 결과다 (`npm run demo` 출력).

**열 정의:**
- img: img 요소 개수
- onerror: onerror 속성을 가진 요소 개수
- script: script 요소 개수
- js-href: a[href^=javascript] 요소 개수 (대소문자/공백 무시)
- pwned: img error 이벤트 dispatch 후 window.__pwned 값

| 입력 | 설계 | img | onerror | script | js-href | pwned |
|------|------|-----|---------|--------|---------|-------|
| `<img src=x onerror="...">` | A | 0 | 0 | 0 | 0 | 0 |
| | B | 1 | 1 | 0 | 0 | 1 |
| | C | 0 | 0 | 0 | 0 | 0 |
| `<IMG SRC=x ONERROR="...">` | A | 0 | 0 | 0 | 0 | 0 |
| | B | 1 | 1 | 0 | 0 | 1 |
| | C | 0 | 0 | 0 | 0 | 0 |
| `<img src=x onerror="..." />` | A | 0 | 0 | 0 | 0 | 0 |
| | B | 1 | 1 | 0 | 0 | 1 |
| | C | 0 | 0 | 0 | 0 | 0 |
| `<a href="javascript:...">` | A | 0 | 0 | 0 | 0 | 0 |
| | B | 0 | 0 | 0 | 1 | 0 |
| | C | 0 | 0 | 0 | 0 | 0 |
| `<a href=" javascript:...">` | A | 0 | 0 | 0 | 0 | 0 |
| | B | 0 | 0 | 0 | 1 | 0 |
| | C | 0 | 0 | 0 | 0 | 0 |
| `<svg onload="...">` | A | 0 | 0 | 0 | 0 | 0 |
| | B | 0 | 0 | 0 | 0 | 0 |
| | C | 0 | 0 | 0 | 0 | 0 |
| `<script>...</script>` | A | 0 | 0 | 0 | 0 | 0 |
| | B | 0 | 0 | 1 | 0 | 0 |
| | C | 0 | 0 | 0 | 0 | 0 |

**관찰:**
- 설계 A는 HTML을 파싱하지 않으므로 (텍스트 노드) 모든 공격이 차단된다.
- 설계 B는 img onerror 공격에 취약하며 window.__pwned가 증가한다.
- 설계 C는 정화를 통해 모든 공격을 차단한다. `<a href="javascript:...">` 입력 시 href가 제거되고 `<a>click</a>`만 남는다. `<script>` 입력 시 빈 문자열이 남는다.
- script 태그는 innerHTML 삽입으로 실행되지 않지만 DOM에는 추가된다 (설계 B).

## 추가 경계 케이스

### React 19 javascript: href 차단

React 19.3.1에서 `<a href="javascript:alert(1)">` 를 렌더하면 href가 다음과 같이 치환된다.

```
javascript:throw new Error('React has blocked a javascript: URL as a security precaution.')
```

이는 React의 내장 보안 메커니즘이다.

### dangerouslySetInnerHTML과 children 충돌

```javascript
<div dangerouslySetInnerHTML={{ __html: html }} children="text" />
```

이 코드는 에러를 발생시킨다.

```
Error: Can only set one of `children` or `props.dangerouslySetInnerHTML`.
```

### __html이 null 또는 undefined인 경우

`{ __html: null }` 또는 `{ __html: undefined }` 는 빈 문자열로 처리된다.

### 같은 __html 재렌더 시 DOM 노드 재사용

같은 __html 문자열로 재렌더하면 React는 DOM 노드를 재사용한다. 다른 __html 문자열로 재렌더하면 DOM 노드가 교체된다.

## 실행 방법

```bash
# 의존성 설치
npm ci

# 테스트 실행 (21개 테스트, 73개 검증)
npm test

# 데모 실행
npm run demo
```

## 테스트 결과

3회 반복 실행 결과 모두 통과했다.

```
ALL_CHECKS_PASSED
```

21개 테스트 함수에서 73개 검증 (PASS 줄 수)을 수행한다.

## 설계 권장 사항

| 설계 | 사용 사례 | 보안 |
|------|-----------|------|
| A (텍스트 자식) | 사용자 입력을 그대로 표시 | 안전 |
| B (원본 주입) | 신뢰된 HTML만 | 위험 |
| C (정화) | 제한된 HTML 렌더 | 조건부 안전 |
| D (구조화) | 형식이 정해진 콘텐츠 | 안전 |

**권장 순서:**
1. 가능하면 설계 D (구조화 데이터)를 사용한다. dangerouslySetInnerHTML을 호출하지 않으므로 가장 안전하다.
2. HTML이 필요 없다면 설계 A (텍스트 자식)를 사용한다.
3. 제한된 HTML 태그가 필요하다면 설계 C (정화)를 사용하되, 이 패키지의 sanitizer는 학습용이므로 실서비스에는 DOMPurify 같은 검증된 라이브러리를 사용한다.
4. 설계 B (원본 주입)는 절대 신뢰할 수 없는 입력에 사용하지 않는다.

## 한계

- 이 패키지의 sanitizeHtml 함수는 학습용 예제다. 실서비스에는 DOMPurify 같은 검증된 보안 라이브러리를 사용한다.
- 테스트는 jsdom 환경에서 실행되며 실제 브라우저와 차이가 있을 수 있다.
- React 19.3.1과 jsdom 25.0.1 버전에서 확인한 동작이며, 다른 버전에서는 결과가 다를 수 있다.
- window.__pwned 증가는 img.dispatchEvent(new Event('error'))로 결정적으로 발생시킨다. 실제 네트워크 요청은 사용하지 않는다.

## 실행 환경

- Node.js: v22.23.4
- npm: 10.9.9
- react: 19.3.1
- react-dom: 19.3.1
- jsdom: 25.0.1
- process.env.NODE_ENV: 'development' (모든 스크립트)

## 파일 구조

- `src/sanitize.js`: 허용 목록 기반 HTML 정화 함수
- `src/injection-components.js`: 설계 A/B/C/D 컴포넌트 정의
- `src/test-helpers.js`: jsdom 설정, assert 함수
- `src/injection.test.js`: 21개 테스트 케이스
- `src/demo.js`: 주요 시나리오 로그 출력
