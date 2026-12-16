# React URL 검색 상태·히스토리 동기화 실패 지점·설계 비교

목록의 검색어(q)·페이지(page)·태그(tag) 필터를 URL 쿼리 문자열에 두어 새로고침·공유·뒤로 가기가 되게 만들 때, 어디서 주소와 화면이 어긋나고 어떤 설계가 막는지를 비교하는 예제다. jsdom(`new JSDOM(html, { url: 'http://localhost/list?...' })`) + react-dom/client createRoot + act로 실제 렌더한다. 버튼은 click, 입력은 네이티브 value setter + input 이벤트로 조작한다. process.env.NODE_ENV는 development, globalThis.IS_REACT_ACT_ENVIRONMENT는 true다. 테스트마다 새 JSDOM으로 격리해 순서·history 의존을 없앤다. 뒤로 가기는 `window.history.back()` 후 popstate가 비동기로 오므로 act 안에서 `await new Promise((r) => setTimeout(r, 20))`처럼 짧게 기다린다. 각 결과는 실제 실행 값으로 테스트에 고정했다.

## 질문

- URL을 useState 초기값으로만 읽으면 뒤로 가기에서 주소와 화면이 어긋나는가?
- 컴포넌트마다 독립 state로 URL을 복사하면 한쪽 pushState가 다른 화면에 안 보이는가?
- state를 effect로 URL에 쓰면 공유 URL이 덮이거나 StrictMode에서 history가 늘어나는가?
- `Number(params.get('page'))`와 `get('tag')`는 어떤 잘못된 값을 만드는가?
- 입력마다 pushState하면 뒤로 가기를 여러 번 눌러야 하는가?
- `createSearchParamsStore` + `useSearchParams`(useSyncExternalStore)는 위 문제를 어떻게 막나?

## 확인한 내용

jsdom 환경에서 React 19 (react 19.3.1, react-dom 19.3.1, jsdom 25.0.1)로 실행한 결과다.

### 실패 A: URL을 useState 초기값으로만 읽기

`/list?q=hello&page=2`에서 마운트하면 화면은 hello다. 버튼으로 `pushState('/list?q=world')` + setState하면 화면 world. `history.back()` 뒤 주소는 `?q=hello&page=2`, 화면은 world, popstate 1회다.

### 실패 B: 컴포넌트마다 독립 state로 URL 복사

Writer가 pushState로 `?q=other`로 바꿔도 Reader 화면은 shared로 남는다. pushState는 popstate를 내지 않는다(0회).

### 실패 C: state를 effect로 URL에 쓰기

초기 state `default`와 effect의 `replaceState('/list?q='+q)`는 공유 URL `?q=shared`로 열어도 마운트 후 `?q=default`로 덮는다. StrictMode를 createRoot의 직접 자식으로 두고 effect 안 pushState를 쓰면 호출 2회, history.length 3이다. state 초기화 + 변경 시 pushState effect는 클릭 뒤 back에서 주소는 이전 값, 화면은 클릭 뒤 값으로 남는다.

### 실패 D: 파싱

`Number(params.get('page'))`는 없는 page를 0, `abc`·`2abc`를 NaN으로 만든다. `page=`는 get `''`·has true, 없는 page는 has false. `tag=a&tag=b`를 get으로 읽으면 첫 값 `a`만 쓴다.

### 선택 E: 입력마다 pushState vs replaceState

같은 입력 시퀀스(a→ab→abc)에서 pushState는 history.length 1→4, replaceState는 1→1이다.

### URLSearchParams·Number 관측

`'a b&c=d+e'` 왕복 보존, `+`와 `%20` 모두 공백, 없는 키 null, 잘못된 `%` 인코딩은 예외 없이 원문 유지(`q=%` → `%`). Number: `''`→0, `'abc'`→NaN, `'-1'`→-1, `'1.5'`→1.5, `'2abc'`→NaN.

### 설계 S: `createSearchParamsStore` + `useSearchParams`

`createSearchParamsStore(window)`와 `useSearchParams(store)`(useSyncExternalStore)다.

- getSnapshot은 `window.location.search` 문자열을 그대로 반환한다. 문자열이라 객체 스냅숏 참조 캐시 문제는 이 패키지의 핵심이 아니다.
- 구독: 첫 구독 때 window `popstate` 리스너 등록, 마지막 구독 해제 때 제거.
- 쓰기: `push(mutate)`/`replace(mutate)`가 현재 searchParams를 복사해 mutate 적용 후 pushState/replaceState하고, 자기 쓰기 뒤 구독자에게 직접 알린다(pushState는 popstate를 내지 않으므로). 다른 파라미터·hash·pathname은 보존한다.
- 같은 store를 쓰는 Writer·Reader가 함께 바뀌고, 뒤로 가기 뒤 주소와 화면이 같다. 언마운트 뒤 구독 0·리스너 제거.
- `readPage(params, { fallback: 1 })`은 없거나 빈 값·정수 아님(`^\d+$` 불일치)·1 미만이면 fallback.
- `readTags(params)`는 getAll 후 빈 문자열 제거·등장 순 중복 제거다. get만 쓰면 중복 키의 첫 값만 남아 필터 목록이 깨진다.
- getServerSnapshot은 빈 문자열을 반환한다.

## 설계 비교 표

같은 시나리오의 실제 결과다.

### 공유 URL로 마운트

| 설계 | 결과 |
|------|------|
| A | 화면 hello, 주소 유지 |
| C | 화면 default, 주소 `?q=default`로 덮임 |
| S | 화면 hello / page 2 / tags a\|b, 주소 유지 |

### 버튼 변경 뒤 주소/화면

| 설계 | 주소 | 화면 |
|------|------|------|
| A | `?q=world` | world |
| S | `?q=world&page=2` | world |

### 뒤로 가기 뒤 주소/화면

| 설계 | 주소 | 화면 |
|------|------|------|
| A | `?q=hello&page=2` | world (어긋남), popstate 1 |
| C | `?q=hello` | world (어긋남) |
| S | `?q=hello&page=2` | hello |

### 다른 컴포넌트 반영

| 설계 | writer | reader |
|------|--------|--------|
| B | other | shared (미반영), popstate 0 |
| S | other | other |

### history 항목 증가

| 설계 | 결과 |
|------|------|
| C StrictMode push | pushState 2, history.length 3 |
| E push 입력 3회 | length 1→4 |
| E replace 입력 3회 | length 1→1 |
| S replace 입력 | length 증가 없음 |

### page 없음/잘못됨, 중복 tag

| 설계 | page 없음 | page=abc | tag=a&tag=b |
|------|-----------|----------|-------------|
| D | Number → 0 | NaN | get → a |
| S | readPage → 1 | 1 | readTags → a\|b |

## 헷갈리는 점

- pushState·replaceState 뒤에는 popstate가 0회다. 자기 쓰기 후 화면을 갱신하려면 store가 직접 알려야 한다.
- StrictMode effect 이중 호출은 createRoot의 직접 자식으로 StrictMode를 둘 때 관측됐다. Wrapper 컴포넌트가 StrictMode를 반환하는 형태에서는 이 환경에서 1회만 실행됐다.
- 새 JSDOM의 history.length는 1이다. pushState 3회면 4, replaceState 3회면 이 jsdom에서는 1로 남는다.
- react-dom을 JSDOM 생성보다 먼저 import하면 `isInputEventSupported`가 false가 되어 입력 이벤트가 onChange로 전달되지 않는다. 테스트는 test-helpers를 react-dom보다 먼저 import한다.

## 한계

- 학습용 구현이며 jsdom history 기준이다. 실제 브라우저 동작은 확인하지 않았다.
- react-router, hash 라우팅 중심 설명, localStorage 영속화([react-persisted-state-localstorage-sync](../react-persisted-state-localstorage-sync/README.md)), 성능 수치, 하이드레이션은 다루지 않는다.
- getServerSnapshot은 빈 문자열 반환만 구현했다.
- 외부 라이브러리는 react, react-dom, jsdom만 사용한다.

## 파일 구성

```
src/
  search-params-store.js   # 설계 S store
  use-search-params.js     # useSyncExternalStore 훅
  parse-helpers.js         # readPage, readTags
  failure-designs.js       # 실패 A~E 훅·컴포넌트
  success-components.js    # 설계 S UI
  test-helpers.js          # JSDOM·assert·입력 헬퍼
  url-search-state.test.js
  url-search-state-demo.js
```

## 실행 방법

```bash
npm ci
npm test
npm run demo
```

## 테스트 결과

3회 반복 실행 모두 통과: PASS 96 FAIL 0 (테스트 함수 42개).

예상하지 못한 console.error는 실패로 집계한다. FAIL: 접두와 허용한 React 오류 경계 안내 문구는 제외한다.

## 실행 환경

에이전트 환경에서 확인:
- Node.js: v22.24.0
- npm: 10.9.9
- react: 19.3.1
- react-dom: 19.3.1
- jsdom: 25.0.1
- process.env.NODE_ENV: development

## 데모 출력 예시

```
> node src/url-search-state-demo.js

=== React URL 검색 상태·히스토리 동기화 실패 지점·설계 비교 ===

## 시나리오: 공유 URL로 마운트
| A | 화면 q=hello 주소=?q=hello&page=2&tag=a&tag=b |
| C | 화면 q=default 주소=?q=default |
| S | 화면 q=hello page=2 tags=a|b 주소=?q=hello&page=2&tag=a&tag=b |

## 시나리오: 버튼 변경 뒤 주소/화면
| A | 주소=?q=world 화면=world |
| S | 주소=?q=world&page=2 화면=world |

## 시나리오: 뒤로 가기 뒤 주소/화면
| A | 주소=?q=hello&page=2 화면=world popstate=1 |
| C | 주소=?q=hello 화면=world |
| S | 주소=?q=hello&page=2 화면=hello |

## 시나리오: 다른 컴포넌트 반영
| B | writer=other reader=shared popstate=0 |
| S | writer=other reader=other |

## 시나리오: history 항목 증가
| C StrictMode | pushState=2 history.length=3 |
| E push 입력3 | history.length 1→4 |
| E replace 입력3 | history.length 1→1 |

## 시나리오: page 없음/잘못됨, 중복 tag
| D Number(missing)=0 Number(abc)=NaN get(tag)=a |
| S readPage(missing)=1 readPage(abc)=1 readTags=a|b |

데모 종료
```
